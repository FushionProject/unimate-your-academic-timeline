const MAX_DOCX_ARCHIVE_BYTES = 10 * 1024 * 1024;
const MAX_DOCX_XML_BYTES = 5 * 1024 * 1024;
const MAX_SYLLABUS_TEXT_CHARS = 80_000;
const WORD_NAMESPACE = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

type DocxEntry = {
  flags: number;
  compression: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
};

function findEndOfCentralDirectory(bytes: DataView): number {
  const minimumOffset = Math.max(0, bytes.byteLength - 22 - 65_535);
  for (let offset = bytes.byteLength - 22; offset >= minimumOffset; offset -= 1) {
    if (bytes.getUint32(offset, true) === 0x06054b50) return offset;
  }
  throw new Error("This Word file is not a valid DOCX document.");
}

function findDocumentEntry(buffer: ArrayBuffer): DocxEntry {
  const bytes = new DataView(buffer);
  const endOffset = findEndOfCentralDirectory(bytes);
  const diskNumber = bytes.getUint16(endOffset + 4, true);
  const centralDirectoryDisk = bytes.getUint16(endOffset + 6, true);
  const entriesOnDisk = bytes.getUint16(endOffset + 8, true);
  const entryCount = bytes.getUint16(endOffset + 10, true);
  const centralDirectorySize = bytes.getUint32(endOffset + 12, true);
  const centralDirectoryOffset = bytes.getUint32(endOffset + 16, true);

  if (
    diskNumber !== 0 ||
    centralDirectoryDisk !== 0 ||
    entriesOnDisk !== entryCount ||
    entryCount === 0xffff ||
    centralDirectoryOffset === 0xffffffff ||
    centralDirectorySize === 0xffffffff ||
    centralDirectoryOffset + centralDirectorySize > bytes.byteLength
  ) {
    throw new Error("This Word file uses an unsupported ZIP format.");
  }

  const decoder = new TextDecoder();
  let offset = centralDirectoryOffset;
  for (let index = 0; index < entryCount; index += 1) {
    if (offset + 46 > bytes.byteLength || bytes.getUint32(offset, true) !== 0x02014b50) {
      throw new Error("This Word file is not a valid DOCX document.");
    }
    const flags = bytes.getUint16(offset + 8, true);
    const compression = bytes.getUint16(offset + 10, true);
    const compressedSize = bytes.getUint32(offset + 20, true);
    const uncompressedSize = bytes.getUint32(offset + 24, true);
    const nameLength = bytes.getUint16(offset + 28, true);
    const extraLength = bytes.getUint16(offset + 30, true);
    const commentLength = bytes.getUint16(offset + 32, true);
    const localHeaderOffset = bytes.getUint32(offset + 42, true);
    const nameStart = offset + 46;
    const recordEnd = nameStart + nameLength + extraLength + commentLength;
    if (recordEnd > bytes.byteLength) {
      throw new Error("This Word file is not a valid DOCX document.");
    }
    const name = decoder.decode(new Uint8Array(buffer, nameStart, nameLength));
    if (name === "word/document.xml") {
      if (flags & 0x1) throw new Error("Password-protected Word files are not supported.");
      if (uncompressedSize > MAX_DOCX_XML_BYTES) {
        throw new Error("This Word document is too large to read safely.");
      }
      if (compression !== 0 && compression !== 8) {
        throw new Error("This Word file uses an unsupported compression format.");
      }
      return { flags, compression, compressedSize, uncompressedSize, localHeaderOffset };
    }
    offset = recordEnd;
  }
  throw new Error("This file does not contain a readable Word document.");
}

async function extractDocumentXml(buffer: ArrayBuffer, entry: DocxEntry): Promise<string> {
  const bytes = new DataView(buffer);
  const headerOffset = entry.localHeaderOffset;
  if (headerOffset + 30 > bytes.byteLength || bytes.getUint32(headerOffset, true) !== 0x04034b50) {
    throw new Error("This Word file is not a valid DOCX document.");
  }
  const fileNameLength = bytes.getUint16(headerOffset + 26, true);
  const extraLength = bytes.getUint16(headerOffset + 28, true);
  const dataOffset = headerOffset + 30 + fileNameLength + extraLength;
  const dataEnd = dataOffset + entry.compressedSize;
  if (dataEnd > bytes.byteLength) {
    throw new Error("This Word file is not a valid DOCX document.");
  }
  const compressed = new Uint8Array(buffer, dataOffset, entry.compressedSize);

  let xmlBytes: Uint8Array<ArrayBuffer>;
  if (entry.compression === 0) {
    xmlBytes = new Uint8Array(compressed);
  } else {
    if (typeof DecompressionStream === "undefined") {
      throw new Error("Your browser cannot read this Word file. Try a PDF or paste the text.");
    }
    let stream: DecompressionStream;
    try {
      stream = new DecompressionStream("deflate-raw");
    } catch {
      throw new Error("Your browser cannot read this Word file. Try a PDF or paste the text.");
    }
    const compressedBuffer = compressed.slice().buffer;
    const reader = new Blob([compressedBuffer]).stream().pipeThrough(stream).getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.byteLength;
        if (length > MAX_DOCX_XML_BYTES) {
          await reader.cancel();
          throw new Error("This Word document is too large to read safely.");
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    xmlBytes = new Uint8Array(length);
    let position = 0;
    for (const chunk of chunks) {
      xmlBytes.set(chunk, position);
      position += chunk.byteLength;
    }
  }

  if (xmlBytes.byteLength !== entry.uncompressedSize) {
    throw new Error("This Word file could not be read completely.");
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(xmlBytes);
}

function paragraphText(paragraph: Element): string {
  let text = "";
  const walker = paragraph.ownerDocument!.createTreeWalker(paragraph, NodeFilter.SHOW_ELEMENT);
  let node = walker.nextNode() as Element | null;
  while (node) {
    if (node.namespaceURI === WORD_NAMESPACE) {
      if (node.localName === "t") text += node.textContent || "";
      else if (node.localName === "tab") text += "\t";
      else if (node.localName === "br" || node.localName === "cr") text += "\n";
    }
    node = walker.nextNode() as Element | null;
  }
  return text.trim();
}

function documentText(xml: string): string {
  const documentXml = new DOMParser().parseFromString(xml, "application/xml");
  if (documentXml.querySelector("parsererror")) {
    throw new Error("This Word file contains a document format we could not read.");
  }
  const body = documentXml.getElementsByTagNameNS(WORD_NAMESPACE, "body")[0];
  if (!body) throw new Error("This file does not contain readable syllabus text.");

  const blocks: string[] = [];
  for (const child of Array.from(body.children)) {
    if (child.namespaceURI !== WORD_NAMESPACE) continue;
    if (child.localName === "p") {
      const text = paragraphText(child);
      if (text) blocks.push(text);
    } else if (child.localName === "tbl") {
      const rows = child.getElementsByTagNameNS(WORD_NAMESPACE, "tr");
      for (const row of Array.from(rows)) {
        const cells = Array.from(row.getElementsByTagNameNS(WORD_NAMESPACE, "tc")).map((cell) =>
          Array.from(cell.getElementsByTagNameNS(WORD_NAMESPACE, "p"))
            .map(paragraphText)
            .filter(Boolean)
            .join(" "),
        );
        const rowText = cells.filter(Boolean).join(" | ");
        if (rowText) blocks.push(rowText);
      }
    }
  }
  const text = blocks.join("\n").trim();
  if (!text) throw new Error("Couldn't find syllabus text in that Word document.");
  if (text.length > MAX_SYLLABUS_TEXT_CHARS) {
    throw new Error(
      "This document has more than 80,000 characters. Try a shorter file or paste an excerpt.",
    );
  }
  return text;
}

/** Extracts plain syllabus text from a DOCX in the browser. No file is uploaded. */
export async function extractDocxText(file: File): Promise<string> {
  if (file.size > MAX_DOCX_ARCHIVE_BYTES) {
    throw new Error(
      "That Word file is larger than 10 MB. Try a smaller file or paste its text instead.",
    );
  }
  const buffer = await file.arrayBuffer();
  const xml = await extractDocumentXml(buffer, findDocumentEntry(buffer));
  return documentText(xml);
}
