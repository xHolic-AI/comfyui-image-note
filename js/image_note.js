import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

console.log("[Image Note] JS loaded");

const PREVIEW_HEIGHT = 260; // px, change to make the preview taller or shorter
const SEED_ROW_HEIGHT = 36; // px

function viewUrl(filename, bust = false) {
  let subfolder = "";
  let name = filename;
  const i = filename.lastIndexOf("/");
  if (i !== -1) {
    subfolder = filename.slice(0, i);
    name = filename.slice(i + 1);
  }
  return api.apiURL(
    `/view?filename=${encodeURIComponent(name)}&type=input&subfolder=${encodeURIComponent(subfolder)}` +
      (bust ? `&rand=${Math.random()}` : "")
  );
}

async function uploadFile(file) {
  const body = new FormData();
  body.append("image", file);
  const resp = await api.fetchApi("/upload/image", { method: "POST", body });
  if (resp.status !== 200) throw new Error(resp.statusText);
  const data = await resp.json();
  return data.subfolder ? `${data.subfolder}/${data.name}` : data.name;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback for when ComfyUI is opened over plain http on another machine
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch {}
    ta.remove();
    return ok;
  }
}

// ---------- Thumbnail browser ----------
let openOverlay = null;
function closeGallery() {
  if (openOverlay) {
    openOverlay.remove();
    openOverlay = null;
    document.removeEventListener("keydown", escHandler, true);
  }
}
function escHandler(e) {
  if (e.key === "Escape") closeGallery();
}

function mkButton(text) {
  const b = document.createElement("button");
  b.textContent = text;
  Object.assign(b.style, {
    padding: "6px 12px", borderRadius: "6px", cursor: "pointer",
    border: "1px solid var(--border-color, #444)",
    background: "var(--comfy-input-bg, #2b2c2f)", color: "var(--input-text, #ddd)",
    fontSize: "13px", whiteSpace: "nowrap",
  });
  return b;
}

function openGallery(imageWidget, selectImage, pickUpload) {
  closeGallery();

  const overlay = document.createElement("div");
  Object.assign(overlay.style, {
    position: "fixed", inset: "0", background: "rgba(0,0,0,0.55)", zIndex: "10000",
    display: "flex", alignItems: "center", justifyContent: "center",
  });

  const panel = document.createElement("div");
  Object.assign(panel.style, {
    background: "var(--comfy-menu-bg, #202124)", color: "var(--input-text, #ddd)",
    border: "1px solid var(--border-color, #444)", borderRadius: "10px",
    width: "min(760px, 92vw)", maxHeight: "82vh", display: "flex",
    flexDirection: "column", padding: "12px", gap: "10px",
    boxShadow: "0 10px 40px rgba(0,0,0,0.5)", fontFamily: "sans-serif", fontSize: "13px",
  });

  const header = document.createElement("div");
  Object.assign(header.style, { display: "flex", gap: "8px" });

  const search = document.createElement("input");
  search.type = "text";
  search.placeholder = "Search images…";
  Object.assign(search.style, {
    flex: "1", padding: "6px 10px", borderRadius: "6px",
    border: "1px solid var(--border-color, #444)",
    background: "var(--comfy-input-bg, #2b2c2f)", color: "inherit",
  });

  const uploadBtn = mkButton("Upload…");
  uploadBtn.onclick = () => { closeGallery(); pickUpload(); };
  const closeBtn = mkButton("✕");
  closeBtn.onclick = closeGallery;

  header.append(search, uploadBtn, closeBtn);

  const grid = document.createElement("div");
  Object.assign(grid.style, {
    display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(130px, 1fr))",
    gap: "8px", overflowY: "auto", paddingRight: "4px",
  });

  const cards = [];
  for (const name of imageWidget.options.values || []) {
    const card = document.createElement("div");
    const selected = name === imageWidget.value;
    Object.assign(card.style, {
      cursor: "pointer", borderRadius: "8px", overflow: "hidden",
      border: selected ? "2px solid #4a9eff" : "2px solid transparent",
      background: "var(--comfy-input-bg, #2b2c2f)",
    });

    const thumb = document.createElement("img");
    thumb.loading = "lazy";
    thumb.src = viewUrl(name);
    Object.assign(thumb.style, {
      width: "100%", height: "120px", objectFit: "cover", display: "block", background: "#111",
    });

    const caption = document.createElement("div");
    caption.textContent = name;
    caption.title = name;
    Object.assign(caption.style, {
      padding: "4px 6px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
    });

    card.append(thumb, caption);
    card.onclick = () => { selectImage(name); closeGallery(); };
    card.onmouseenter = () => { if (!selected) card.style.borderColor = "#777"; };
    card.onmouseleave = () => { if (!selected) card.style.borderColor = "transparent"; };

    grid.append(card);
    cards.push({ name: name.toLowerCase(), card });
  }

  search.oninput = () => {
    const q = search.value.trim().toLowerCase();
    for (const { name, card } of cards) card.style.display = name.includes(q) ? "" : "none";
  };

  panel.append(header, grid);
  overlay.append(panel);
  overlay.addEventListener("mousedown", (e) => { if (e.target === overlay) closeGallery(); });
  document.addEventListener("keydown", escHandler, true);

  document.body.append(overlay);
  openOverlay = overlay;
  search.focus();
}

// ---------- Node ----------
app.registerExtension({
  name: "ImageNote.ImageAboveText",

  beforeRegisterNodeDef(nodeType, nodeData) {
    if (nodeData.name !== "ImageNote") return;

    const onNodeCreated = nodeType.prototype.onNodeCreated;
    nodeType.prototype.onNodeCreated = function () {
      const r = onNodeCreated?.apply(this, arguments);
      const node = this;
      const imageWidget = node.widgets.find((w) => w.name === "image");

      // ----- Preview: fixed-height box, image scaled to fit inside it -----
      const wrap = document.createElement("div");
      Object.assign(wrap.style, {
        width: "100%", height: `${PREVIEW_HEIGHT}px`, display: "flex",
        flexDirection: "column", alignItems: "center", gap: "4px",
        overflow: "hidden", boxSizing: "border-box",
      });

      const imgBox = document.createElement("div");
      Object.assign(imgBox.style, {
        flex: "1 1 0", minHeight: "0", width: "100%", display: "flex",
        alignItems: "center", justifyContent: "center", overflow: "hidden",
      });

      const img = document.createElement("img");
      img.title = "Click to browse images";
      Object.assign(img.style, {
        maxWidth: "100%", maxHeight: "100%", objectFit: "contain",
        display: "block", cursor: "pointer",
      });
      imgBox.append(img);

      const label = document.createElement("div");
      Object.assign(label.style, { flex: "0 0 auto", fontSize: "12px", opacity: "0.85" });

      wrap.append(imgBox, label);

      img.onload = () => { label.textContent = `${img.naturalWidth} × ${img.naturalHeight}`; };
      img.onerror = () => { label.textContent = ""; };

      const update = () => {
        const v = imageWidget?.value;
        if (v) img.src = viewUrl(v, true);
        else { img.removeAttribute("src"); label.textContent = ""; }
      };

      const selectImage = (name) => {
        const values = imageWidget.options.values;
        if (!values.includes(name)) values.push(name);
        imageWidget.value = name;
        imageWidget.callback?.(name);
        node.setDirtyCanvas?.(true, true);
      };

      // ----- Upload -----
      const fileInput = document.createElement("input");
      fileInput.type = "file";
      fileInput.accept = "image/*";
      fileInput.style.display = "none";
      document.body.append(fileInput);

      const handleFile = async (file) => {
        try {
          selectImage(await uploadFile(file));
        } catch (e) {
          alert("Image upload failed: " + e.message);
        }
      };
      fileInput.onchange = () => {
        if (fileInput.files.length) handleFile(fileInput.files[0]);
        fileInput.value = "";
      };
      const pickUpload = () => fileInput.click();

      const browse = () => openGallery(imageWidget, selectImage, pickUpload);
      img.addEventListener("click", browse);

      node.addWidget("button", "browse / upload images", null, browse, { serialize: false });
      node.addDOMWidget("preview", "image_note_preview", wrap, {
        serialize: false,
        hideOnZoom: false,
        getMinHeight: () => PREVIEW_HEIGHT + 8,
        getMaxHeight: () => PREVIEW_HEIGHT + 8,
      });

      // ----- Note box goes below the preview -----
      const ti = node.widgets.findIndex((w) => w.name === "text");
      if (ti !== -1) {
        const [textWidget] = node.widgets.splice(ti, 1);
        node.widgets.push(textWidget);
      }

      // ----- Seed row: one-line field + Copy button, at the very bottom -----
      const seedRow = document.createElement("div");
      Object.assign(seedRow.style, {
        display: "flex", gap: "6px", width: "100%", height: `${SEED_ROW_HEIGHT}px`,
        alignItems: "center", boxSizing: "border-box",
      });

      const seedInput = document.createElement("input");
      seedInput.type = "text";
      seedInput.placeholder = "seed";
      seedInput.spellcheck = false;
      Object.assign(seedInput.style, {
        flex: "1", minWidth: "0", height: "100%", padding: "0 10px", boxSizing: "border-box",
        borderRadius: "6px", border: "1px solid var(--border-color, #444)",
        background: "var(--comfy-input-bg, #2b2c2f)", color: "var(--input-text, #ddd)",
        fontSize: "13px", outline: "none",
      });

      const copyBtn = mkButton("Copy");
      copyBtn.style.height = "100%";
      copyBtn.onclick = async () => {
        const ok = await copyText(seedInput.value);
        copyBtn.textContent = ok ? "Copied!" : "Failed";
        setTimeout(() => (copyBtn.textContent = "Copy"), 1200);
      };

      seedRow.append(seedInput, copyBtn);

      node.addDOMWidget("seed", "image_note_seed", seedRow, {
        getValue: () => seedInput.value,
        setValue: (v) => { seedInput.value = v ?? ""; },
        hideOnZoom: false,
        getMinHeight: () => SEED_ROW_HEIGHT + 4,
        getMaxHeight: () => SEED_ROW_HEIGHT + 4,
      });

      // ----- Refresh the preview when the dropdown changes -----
      const cb = imageWidget.callback;
      imageWidget.callback = function () {
        const res = cb?.apply(this, arguments);
        update();
        return res;
      };

      // ----- Drag-and-drop an image file onto the node -----
      node.onDragOver = (e) => !!e?.dataTransfer?.types?.includes("Files");
      node.onDragDrop = (e) => {
        const f = [...(e.dataTransfer?.files || [])].find((f) => f.type.startsWith("image/"));
        if (f) { handleFile(f); return true; }
        return false;
      };

      const onRemoved = node.onRemoved;
      node.onRemoved = function () {
        fileInput.remove();
        return onRemoved?.apply(this, arguments);
      };

      node._imageNoteUpdate = update;
      requestAnimationFrame(update);
      node.setSize([Math.max(node.size[0], 300), node.computeSize()[1]]);
      return r;
    };

    // Show the saved image when a workflow is loaded
    const onConfigure = nodeType.prototype.onConfigure;
    nodeType.prototype.onConfigure = function () {
      const r = onConfigure?.apply(this, arguments);
      this._imageNoteUpdate?.();
      return r;
    };
  },
});