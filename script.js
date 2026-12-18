const STORAGE_KEY = "schoolLostFoundItems";
const reportForm = document.getElementById("reportForm");
const itemList = document.getElementById("itemList");
const emptyState = document.getElementById("emptyState");
const searchInput = document.getElementById("searchInput");
const typeFilter = document.getElementById("typeFilter");
const statusFilter = document.getElementById("statusFilter");
const formMessage = document.getElementById("formMessage");
const matchList = document.getElementById("matchList");
const matchEmpty = document.getElementById("matchEmpty");
const matchNotice = document.getElementById("matchNotice");
const imageInput = document.getElementById("itemImage");
const imagePreviewWrap = document.getElementById("imagePreviewWrap");
const imagePreview = document.getElementById("imagePreview");
const removeImageButton = document.getElementById("removeImage");
let selectedImageData = "";

let items = loadItems();

// ตั้งวันที่เริ่มต้นเป็นวันปัจจุบันตามเวลาท้องถิ่นของเครื่อง
const dateField = document.getElementById("itemDate");
if (dateField) {
  const today = new Date();
  const localDate = new Date(today.getTime() - today.getTimezoneOffset() * 60000)
    .toISOString().slice(0, 10);
  dateField.max = localDate;
  dateField.value = localDate;
}

function loadItems() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? JSON.parse(saved) : [];
  } catch (error) {
    console.error("อ่านข้อมูลที่บันทึกไว้ไม่สำเร็จ", error);
    return [];
  }
}

function saveItems() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

function thaiDate(dateString) {
  if (!dateString) return "ไม่ระบุวันที่";
  const date = new Date(`${dateString}T12:00:00+07:00`);
  return new Intl.DateTimeFormat("th-TH", {
    day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok"
  }).format(date);
}

function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function renderItems() {
  const keyword = searchInput.value.trim().toLocaleLowerCase("th");
  const selectedType = typeFilter.value;
  const selectedStatus = statusFilter.value;

  const filtered = items.filter((item) => {
    const searchable = `${item.name} ${item.color || ""} ${item.brand || ""} ${item.location} ${item.detail}`.toLocaleLowerCase("th");
    const matchesKeyword = searchable.includes(keyword);
    const matchesType = selectedType === "all" || item.type === selectedType;
    const matchesStatus = selectedStatus === "all"
      || (selectedStatus === "returned" && item.status === "returned")
      || (selectedStatus === "active" && item.status !== "returned");
    return matchesKeyword && matchesType && matchesStatus;
  });

  itemList.replaceChildren();
  emptyState.hidden = filtered.length !== 0;

  filtered.sort((a, b) => b.createdAt - a.createdAt).forEach((item) => {
    const card = createElement("article", "item-card");
    const top = createElement("div", "item-card-top");
    top.append(
      createElement("span", `type-badge ${item.type}`, item.type === "lost" ? "แจ้งของหาย" : "แจ้งพบสิ่งของ"),
      createElement("span", `status-badge ${item.status === "returned" ? "returned" : ""}`,
        item.status === "returned" ? "ได้รับคืนแล้ว" : "กำลังดำเนินการ")
    );

    const title = createElement("h3", "", item.name);
    const meta = createElement("div", "item-meta");
    meta.append(
      createElement("span", "", `⌖  ${item.location}`),
      createElement("span", "", `▦  วันที่เกิดเหตุ ${thaiDate(item.eventDate)}`)
    );
    if (item.image) {
      const photo = createElement("img", "item-photo");
      photo.src = item.image;
      photo.alt = `รูปภาพ${item.name}`;
      photo.loading = "lazy";
      photo.addEventListener("click", () => openPhoto(item.image, item.name));
      card.append(top, title, meta, photo);
    } else {
      card.append(top, title, meta, createElement("div", "photo-placeholder", "ไม่มีรูปภาพแนบ"));
    }
    const extraSpecs = [item.color ? `สี ${item.color}` : "", item.brand ? `ยี่ห้อ ${item.brand}` : ""].filter(Boolean).join(" · ");
    const detailText = [extraSpecs, item.detail || "ไม่มีรายละเอียดเพิ่มเติม"].filter(Boolean).join(" — ");
    const detail = createElement("p", "item-detail", detailText);
    const foot = createElement("div", "item-card-foot");
    foot.appendChild(createElement("span", "item-date", `ลงประกาศ ${thaiDate(item.createdDate)}`));

    const action = createElement("button", "item-action",
      item.status === "returned" ? "ดำเนินการเรียบร้อย" : "ทำเครื่องหมายว่าได้รับคืน");
    action.type = "button";
    action.dataset.id = item.id;
    action.disabled = item.status === "returned";
    foot.appendChild(action);

    card.append(detail, foot);
    itemList.appendChild(card);
  });

  updateStats();
  renderMatches();
}

function normalizeMatchText(value) {
  return String(value || "").toLocaleLowerCase("th")
    .replace(/[ก-๙a-z0-9]+/g, (word) => word.trim())
    .replace(/[^ก-๙a-z0-9]+/g, " ").trim();
}

function matchScore(lost, found) {
  const fields = [
    [lost.name, found.name, 4],
    [lost.color, found.color, 2],
    [lost.brand, found.brand, 2],
    [lost.location, found.location, 2],
    [lost.detail, found.detail, 1]
  ];
  let earned = 0;
  let possible = 0;
  for (const [left, right, weight] of fields) {
    const a = normalizeMatchText(left);
    const b = normalizeMatchText(right);
    if (!a || !b) continue;
    possible += weight;
    if (a === b || a.includes(b) || b.includes(a)) earned += weight;
    else {
      const aWords = new Set(a.split(/\s+/));
      const bWords = new Set(b.split(/\s+/));
      const overlap = [...aWords].filter((word) => bWords.has(word)).length;
      const ratio = overlap / Math.max(aWords.size, bWords.size, 1);
      if (ratio >= 0.5) earned += weight * ratio;
    }
  }
  return possible ? Math.round((earned / possible) * 100) : 0;
}

function renderMatches() {
  if (!matchList || !matchEmpty) return;
  const lostItems = items.filter((item) => item.type === "lost" && item.status !== "returned");
  const foundItems = items.filter((item) => item.type === "found" && item.status !== "returned");
  const matches = [];
  for (const lost of lostItems) {
    for (const found of foundItems) {
      const score = matchScore(lost, found);
      if (score >= 35) matches.push({ lost, found, score });
    }
  }
  matches.sort((a, b) => b.score - a.score || b.found.createdAt - a.found.createdAt);
  matchList.replaceChildren();
  matchEmpty.hidden = matches.length > 0;
  for (const match of matches.slice(0, 12)) {
    const card = createElement("article", "match-card");
    const head = createElement("div", "match-card-head");
    head.append(
      createElement("span", "match-label", "พบคู่ที่อาจตรงกัน"),
      createElement("strong", "match-score", `${match.score}% ใกล้เคียง`)
    );
    const pair = createElement("div", "match-pair");
    const makeSide = (item, label) => {
      const side = createElement("div", "match-side");
      side.appendChild(createElement("span", "match-type", label));
      if (item.image) {
        const img = createElement("img", "match-photo");
        img.src = item.image;
        img.alt = `รูป${item.name}`;
        side.appendChild(img);
      }
      side.appendChild(createElement("strong", "", item.name));
      side.appendChild(createElement("small", "", `สี: ${item.color || "ไม่ระบุ"} · ยี่ห้อ: ${item.brand || "ไม่ระบุ"}`));
      side.appendChild(createElement("small", "", `สถานที่: ${item.location}`));
      return side;
    };
    pair.append(makeSide(match.lost, "รายการแจ้งของหาย"), makeSide(match.found, "รายการแจ้งพบ"));
    const note = createElement("p", "match-disclaimer", "ผลการจับคู่เป็นเพียงคำแนะนำ โปรดตรวจสอบจุดสังเกตและติดต่อครูหรือผู้ดูแลก่อนรับสิ่งของคืน");
    card.append(head, pair, note);
    matchList.appendChild(card);
  }
}

function showMatchNotice(previousCount) {
  if (!matchNotice) return;
  const lostItems = items.filter((item) => item.type === "lost" && item.status !== "returned");
  const foundItems = items.filter((item) => item.type === "found" && item.status !== "returned");
  const count = lostItems.reduce((total, lost) => total + foundItems.filter((found) => matchScore(lost, found) >= 35).length, 0);
  if (count > previousCount) {
    matchNotice.textContent = "ระบบ Smart Match พบรายการที่อาจตรงกันใหม่ กรุณาตรวจสอบรายการด้านล่าง";
    matchNotice.hidden = false;
  }
}

function updateStats() {
  document.getElementById("statTotal").textContent = items.length;
  document.getElementById("statLost").textContent = items.filter((item) => item.type === "lost" && item.status !== "returned").length;
  document.getElementById("statFound").textContent = items.filter((item) => item.type === "found" && item.status !== "returned").length;
  document.getElementById("statReturned").textContent = items.filter((item) => item.status === "returned").length;
}

reportForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const formData = new FormData(reportForm);
  const name = String(formData.get("itemName") || "").trim();
  const location = String(formData.get("itemLocation") || "").trim();

  if (!name || !location || !formData.get("itemDate")) {
    showMessage("กรุณากรอกชื่อสิ่งของ สถานที่ และวันที่ให้ครบถ้วน", true);
    return;
  }

  const now = new Date();
  const newItem = {
    id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    type: formData.get("itemType"),
    image: selectedImageData,
    name,
    location,
    color: String(formData.get("itemColor") || "").trim(),
    brand: String(formData.get("itemBrand") || "").trim(),
    eventDate: formData.get("itemDate"),
    reporter: String(formData.get("reporterName") || "").trim(),
    detail: String(formData.get("itemDetail") || "").trim(),
    status: "active",
    createdAt: now.getTime(),
    createdDate: now.toISOString().slice(0, 10)
  };

  const previousMatchCount = items.filter((item) => item.type === "lost" && item.status !== "returned")
    .reduce((total, lost) => total + items.filter((item) => item.type === "found" && item.status !== "returned" && matchScore(lost, item) >= 35).length, 0);
  items.push(newItem);
  try {
    saveItems();
  } catch (error) {
    items.pop();
    showMessage("พื้นที่จัดเก็บในเบราว์เซอร์ไม่เพียงพอ กรุณาลดจำนวนรูปภาพหรือใช้รูปที่มีขนาดเล็กลง", true);
    return;
  }
  reportForm.reset();
  clearSelectedImage();
  showMessage("ส่งประกาศเรียบร้อยแล้ว ข้อมูลถูกบันทึกในเบราว์เซอร์เครื่องนี้");
  searchInput.value = "";
  typeFilter.value = "all";
  statusFilter.value = "active";
  renderItems();
  renderMatches();
  showMatchNotice(previousMatchCount);
  document.getElementById("items").scrollIntoView({ behavior: "smooth" });
});

function showMessage(message, isError = false) {
  formMessage.textContent = message;
  formMessage.classList.toggle("error", isError);
}

function clearSelectedImage() {
  selectedImageData = "";
  imageInput.value = "";
  imagePreview.removeAttribute("src");
  imagePreviewWrap.hidden = true;
}

function compressImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("อ่านไฟล์รูปภาพไม่สำเร็จ"));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("ไฟล์นี้ไม่ใช่รูปภาพที่รองรับ"));
      image.onload = () => {
        const maxSide = 1100;
        const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);
        const context = canvas.getContext("2d");
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

imageInput.addEventListener("change", async () => {
  const file = imageInput.files[0];
  if (!file) {
    clearSelectedImage();
    return;
  }

  const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
  if (!allowedTypes.includes(file.type)) {
    clearSelectedImage();
    showMessage("กรุณาเลือกไฟล์ JPG, PNG หรือ WEBP เท่านั้น", true);
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    clearSelectedImage();
    showMessage("รูปภาพต้นฉบับต้องมีขนาดไม่เกิน 5 MB", true);
    return;
  }

  try {
    selectedImageData = await compressImage(file);
    imagePreview.src = selectedImageData;
    imagePreviewWrap.hidden = false;
    showMessage("เพิ่มรูปภาพเรียบร้อยแล้ว");
  } catch (error) {
    clearSelectedImage();
    showMessage(error.message || "ไม่สามารถเพิ่มรูปภาพได้", true);
  }
});

removeImageButton.addEventListener("click", () => {
  clearSelectedImage();
  showMessage("นำรูปภาพออกแล้ว");
});

function openPhoto(source, description) {
  const lightbox = createElement("div", "photo-lightbox");
  lightbox.setAttribute("role", "dialog");
  lightbox.setAttribute("aria-label", "ดูรูปภาพสิ่งของ");
  const closeButton = createElement("button", "", "×");
  closeButton.type = "button";
  closeButton.setAttribute("aria-label", "ปิดรูปภาพ");
  const fullImage = createElement("img");
  fullImage.src = source;
  fullImage.alt = `รูปภาพ${description}`;
  closeButton.addEventListener("click", () => lightbox.remove());
  lightbox.addEventListener("click", (event) => {
    if (event.target === lightbox) lightbox.remove();
  });
  lightbox.append(closeButton, fullImage);
  document.body.appendChild(lightbox);
}

itemList.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-id]");
  if (!button) return;

  const selected = items.find((item) => item.id === button.dataset.id);
  if (!selected || selected.status === "returned") return;

  const confirmed = window.confirm("ยืนยันเปลี่ยนสถานะรายการนี้เป็น “ได้รับคืนแล้ว” หรือไม่?");
  if (!confirmed) return;

  selected.status = "returned";
  saveItems();
  renderItems();
});

searchInput.addEventListener("input", renderItems);
typeFilter.addEventListener("change", renderItems);
statusFilter.addEventListener("change", renderItems);
document.getElementById("currentYear").textContent = new Date().getFullYear();

renderItems();
