import { unzip, zip } from "./vendor/fflate.mjs";

const MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const PRESENTATION = "ppt/presentation.xml";
const CONTENT_TYPES = "[Content_Types].xml";
const NOTES_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml";
const P = "http://schemas.openxmlformats.org/presentationml/2006/main";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const RELS = "http://schemas.openxmlformats.org/package/2006/relationships";
const XML = "http://www.w3.org/XML/1998/namespace";
const BASE_URL = "https://pptx.invalid/";
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const parser = new DOMParser();
const serializer = new XMLSerializer();

function readXml(files, path) {
  if (!files[path]) {
    throw new Error(`The PowerPoint package is missing ${path}.`);
  }
  return parseXml(decoder.decode(files[path]));
}

function parseXml(source) {
  const xml = parser.parseFromString(source, "application/xml");
  if (xml.getElementsByTagName("parsererror").length) {
    throw new Error("The PowerPoint package contains invalid XML.");
  }
  return xml;
}

function writeXml(files, path, xml) {
  files[path] = encoder.encode(serializer.serializeToString(xml));
}

function relationshipPart(path) {
  const split = path.lastIndexOf("/") + 1;
  return `${path.slice(0, split)}_rels/${path.slice(split)}.rels`;
}

function relationships(xml) {
  return Array.from(xml.getElementsByTagNameNS(RELS, "Relationship"));
}

function relationshipById(xml, id) {
  return relationships(xml).find((item) => item.getAttribute("Id") === id);
}

function resolvePart(owner, relationship) {
  const target = relationship?.getAttribute("Target");
  if (!target || relationship.getAttribute("TargetMode") === "External") {
    throw new Error("The PowerPoint package has a missing or external document relationship.");
  }
  const url = new URL(target, new URL(owner, BASE_URL));
  if (url.origin !== new URL(BASE_URL).origin) {
    throw new Error("The PowerPoint package has an external document relationship.");
  }
  return decodeURI(url.pathname.slice(1));
}

function relativePart(owner, target) {
  const folder = owner.split("/").slice(0, -1);
  const parts = target.split("/");
  while (folder.length && folder[0] === parts[0]) {
    folder.shift();
    parts.shift();
  }
  return "../".repeat(folder.length) + parts.map(encodeURIComponent).join("/");
}

function addRelationship(xml, id, type, target) {
  const rel = xml.createElementNS(RELS, "Relationship");
  rel.setAttribute("Id", id);
  rel.setAttribute("Type", `${R}/${type}`);
  rel.setAttribute("Target", target);
  xml.documentElement.append(rel);
}

function addNotesRelationship(xml, target) {
  const existingIds = new Set(relationships(xml).map((item) => item.getAttribute("Id")));
  let number = 1;
  while (existingIds.has(`rId${number}`)) {
    number += 1;
  }
  addRelationship(xml, `rId${number}`, "notesSlide", target);
}

function createNotes() {
  return parseXml(`<p:notes xmlns:p="${P}" xmlns:a="${A}">
  <p:cSld><p:spTree>
    <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
    <p:grpSpPr/>
    <p:sp>
      <p:nvSpPr>
        <p:cNvPr id="2" name="Slide Image Placeholder"/>
        <p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr>
        <p:nvPr><p:ph type="sldImg"/></p:nvPr>
      </p:nvSpPr>
      <p:spPr/>
    </p:sp>
    <p:sp>
      <p:nvSpPr>
        <p:cNvPr id="3" name="Notes Placeholder"/>
        <p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr>
        <p:nvPr><p:ph type="body" idx="1"/></p:nvPr>
      </p:nvSpPr>
      <p:spPr/>
      <p:txBody><a:bodyPr/><a:lstStyle/></p:txBody>
    </p:sp>
  </p:spTree></p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:notes>`);
}

function notesBody(xml) {
  const shape = Array.from(xml.getElementsByTagNameNS(P, "sp"))
    .find((item) => Array.from(item.getElementsByTagNameNS(P, "ph"))
      .some((placeholder) => placeholder.getAttribute("type") === "body"));
  const body = shape?.getElementsByTagNameNS(P, "txBody")[0];
  if (!body) {
    throw new Error("A PowerPoint speaker notes page has no notes placeholder.");
  }
  return body;
}

function writeNotes(files, notesPath, noteXml, note) {
  const body = notesBody(noteXml);
  const lines = note.split(/\r\n?|\n/);
  // Separate the new annotation from any existing speaker notes.
  if (body.textContent.trim()) {
    lines.unshift("");
  }
  for (const line of lines) {
    const paragraph = noteXml.createElementNS(A, "a:p");
    if (line) {
      const run = noteXml.createElementNS(A, "a:r");
      const text = noteXml.createElementNS(A, "a:t");
      text.setAttributeNS(XML, "xml:space", "preserve");
      // XML 1.0 excludes control characters that can still arrive via paste.
      text.textContent = line.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "\uFFFD");
      run.append(text);
      paragraph.append(run);
    }
    body.append(paragraph);
  }
  writeXml(files, notesPath, noteXml);
}

function newNotesPart(files, types, master, number, slidePath, slideRelsPath, slideRels) {
  const notesPath = `ppt/notesSlides/notesSlide${number}.xml`;
  const notesRels = parseXml(`<Relationships xmlns="${RELS}"/>`);
  addRelationship(notesRels, "rId1", "slide", relativePart(notesPath, slidePath));
  addRelationship(notesRels, "rId2", "notesMaster", relativePart(notesPath, master));
  writeXml(files, relationshipPart(notesPath), notesRels);

  addNotesRelationship(slideRels, relativePart(slidePath, notesPath));
  writeXml(files, slideRelsPath, slideRels);

  const type = types.createElementNS(types.documentElement.namespaceURI, "Override");
  type.setAttribute("PartName", `/${notesPath}`);
  type.setAttribute("ContentType", NOTES_TYPE);
  types.documentElement.append(type);
  return notesPath;
}

/** Append reader annotations to native PowerPoint speaker notes by slide position. */
export async function exportLecturePptx(sourceBytes, notes) {
  const annotations = Object.entries(notes).filter(([, value]) => (
    typeof value === "string" && value.trim()
  ));
  if (annotations.length === 0) {
    return new Blob([sourceBytes], { type: MIME });
  }

  const files = await new Promise((resolve, reject) => {
    unzip(new Uint8Array(sourceBytes), (error, entries) => {
      if (error) reject(error);
      else resolve(entries);
    });
  });
  const presentation = readXml(files, PRESENTATION);
  const presentationRels = readXml(files, relationshipPart(PRESENTATION));
  const slides = Array.from(presentation.getElementsByTagNameNS(P, "sldId"));
  const masterId = presentation.getElementsByTagNameNS(P, "notesMasterId")[0];
  const master = resolvePart(PRESENTATION, relationshipById(
    presentationRels, masterId?.getAttributeNS(R, "id")
  ));
  const types = readXml(files, CONTENT_TYPES);
  const notePartNumbers = Object.keys(files)
    .map((path) => Number(path.match(/^ppt\/notesSlides\/notesSlide(\d+)\.xml$/)?.[1] || 0));
  let nextNotePart = Math.max(0, ...notePartNumbers) + 1;
  let addedNotesParts = false;

  for (const [position, note] of annotations) {
    const slideId = slides[Number(position) - 1];
    if (!slideId) {
      throw new Error(`Slide ${position} is missing from the PowerPoint package.`);
    }
    const slidePath = resolvePart(PRESENTATION, relationshipById(
      presentationRels, slideId.getAttributeNS(R, "id")
    ));
    const slideRelsPath = relationshipPart(slidePath);
    const slideRels = readXml(files, slideRelsPath);
    const notesRel = relationships(slideRels)
      .find((item) => item.getAttribute("Type") === `${R}/notesSlide`);

    if (notesRel) {
      const notesPath = resolvePart(slidePath, notesRel);
      writeNotes(files, notesPath, readXml(files, notesPath), note);
    } else {
      const notesPath = newNotesPart(files, types, master, nextNotePart, slidePath, slideRelsPath, slideRels);
      writeNotes(files, notesPath, createNotes(), note);
      nextNotePart += 1;
      addedNotesParts = true;
    }
  }
  if (addedNotesParts) {
    writeXml(files, CONTENT_TYPES, types);
  }

  const bytes = await new Promise((resolve, reject) => {
    zip(files, { level: 3 }, (error, data) => {
      if (error) reject(error);
      else resolve(data);
    });
  });
  return new Blob([bytes], { type: MIME });
}
