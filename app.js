
const KEY = "dealDhamakaAgentV2";
const $ = id => document.getElementById(id);

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
}[c]));

const uid = () => crypto.randomUUID
  ? crypto.randomUUID()
  : Date.now() + "-" + Math.random().toString(16).slice(2);

let state = { contacts: [], products: [], shares: [], activity: [], templates: [] };
let batch = [], batchIndex = 0;
let selectedContacts = new Set(), selectedProducts = new Set();

// Robust duplicate-share detection for both current and older history records.
// IDs are preferred; normalized phone/name and product name are legacy fallbacks.
function normalizeMatchText(value) {
  return String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}
function normalizeMatchPhone(value) {
  return String(value ?? "").replace(/\D/g, "").replace(/^0+/, "");
}
// A "share again" tick lasts only while that person stays selected in this session.
const RESHARE_SESSION_START = Date.now();
function isReshareAllowed(contactId, productId) {
  const events = (state.activity || []).filter(a =>
    a && a.type === "deal_dhamaka_reshare_override" &&
    String(a.contactId) === String(contactId) &&
    String(a.productId) === String(productId)
  ).sort((a,b) => Number(a.time || 0) - Number(b.time || 0));
  const last = events[events.length - 1];
  return Boolean(last && last.enabled === true && Number(last.time || 0) >= RESHARE_SESSION_START);
}
function setReshareAllowed(contactId, productId, enabled) {
  state.activity.push({id:uid(),type:"deal_dhamaka_reshare_override",
    contactId:String(contactId),productId:String(productId),enabled:!!enabled,time:Date.now()});
  save();
}
function hasSharedPair(contactId, productId) {
  if (isReshareAllowed(contactId, productId)) return false;
  const contact = state.contacts.find(c => String(c.id) === String(contactId));
  const product = state.products.find(p => String(p.id) === String(productId));
  if (!contact || !product) return false;
  const contactPhone = normalizeMatchPhone(contact.phone);
  const contactName = normalizeMatchText(contact.name);
  const productNames = new Set([
    normalizeMatchText(product.name),
    normalizeMatchText(product.brand),
    normalizeMatchText([product.brand, product.name].filter(Boolean).join(" "))
  ].filter(Boolean));
  return state.shares.some(s => {
    // Prefer stable IDs, but also check normalized legacy fields. Some imported
    // records have stale/empty IDs while their phone/product text still matches.
    const shareProductId = s.productId == null ? "" : String(s.productId).trim();
    const shareProductText = normalizeMatchText(s.productName || s.name || "");
    const shareBrandText = normalizeMatchText(s.brand || "");
    const productMatch = (shareProductId && shareProductId === String(productId)) ||
      (shareProductText && productNames.has(shareProductText)) ||
      (shareBrandText && productNames.has(shareBrandText)) ||
      (shareProductText && shareBrandText && productNames.has(normalizeMatchText(`${s.brand || ""} ${s.productName || s.name || ""}`)));

    const shareContactId = s.contactId == null ? "" : String(s.contactId).trim();
    const sharePhone = normalizeMatchPhone(s.phone || s.whatsapp || s.contactPhone);
    const shareName = normalizeMatchText(s.contactName || s.nameOfContact || "");
    const contactMatch = (shareContactId && shareContactId === String(contactId)) ||
      (contactPhone && sharePhone && contactPhone === sharePhone) ||
      (contactName && shareName && contactName === shareName);
    return Boolean(productMatch && contactMatch);
  });
}
function getEligibleContactsForProducts(productIds) {
  const ids = [...new Set((productIds || []).map(String).filter(Boolean))];
  if (!ids.length) return state.contacts;
  // Exclude a recipient only when every selected product was already shared.
  // If at least one selected product is new, keep the recipient visible; batch
  // construction skips only the already-shared product/contact pairs.
  return state.contacts.filter(c => ids.some(productId => !hasSharedPair(c.id, productId)));
}

/* =========================
   DATA AND STORAGE
========================= */

function load() {
  try {
    const x = JSON.parse(localStorage.getItem(KEY) || "{}");

    state = {
      contacts: Array.isArray(x.contacts) ? x.contacts : [],
      products: Array.isArray(x.products) ? x.products : [],
      shares: Array.isArray(x.shares) ? x.shares : [],
      activity: Array.isArray(x.activity) ? x.activity : [],
      templates: Array.isArray(x.templates) ? x.templates : []
    };

    
state.products = state.products.map(p => ({
  ...p,
  allottedQty:
    Number.isFinite(Number(p.allottedQty)) &&
    Number(p.allottedQty) >= 0
      ? Number(p.allottedQty)
      : 0,
  quantityUnit: p.quantityUnit || "units",
  dealStatus: p.dealStatus === "closed" ? "closed" : "active"
}));


    state.shares = state.shares.map(s => {
      const record = { ...s };
      delete record.fulfilled;
      delete record.fulfilledAt;

      return {
        ...record,
        ordered: !!record.ordered,
        orderedAt: record.orderedAt || ""
      };
    });
  } catch (e) {
    state = { contacts: [], products: [], shares: [], activity: [], templates: [] };
  }
}

function save() {
  localStorage.setItem(KEY, JSON.stringify(state));
  updateStats();
}

function quantity(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function formatQuantity(value) {
  const n = Number(value) || 0;
  return Number.isInteger(n)
    ? String(n)
    : String(Number(n.toFixed(2)));
}

/* =========================
   INVENTORY CALCULATIONS
   OPTION A:
   Each share record consumes one allotted unit.
========================= */

function productTotals(productId) {
  const product = state.products.find(
    p => String(p.id) === String(productId)
  );

  const records = state.shares.filter(
    s => String(s.productId) === String(productId)
  );

  const allotted = quantity(product && product.allottedQty);
  const shared = records.length;
  const ordered = records.filter(s => !!s.ordered).length;

  return {
    allotted,
    shared,
    ordered,
    pendingAllotted: Math.max(0, allotted - shared),
    pendingOrdered: Math.max(0, shared - ordered),
    available: Math.max(0, allotted - shared),
    shortage: Math.max(0, shared - allotted),
    unit: (product && product.quantityUnit) || "units"
  };
}

function renderInventoryOverview() { /* Home inventory is consolidated in dashboard.js. */ }

function updateStats() {
  $("contactCount").textContent = state.contacts.length;
  $("productCount").textContent = state.products.length;
  $("sentCount").textContent = state.shares.length;

  renderInventoryOverview();
}

/* =========================
   PAGE NAVIGATION
========================= */

function showPage(name) {
  // Seven primary destinations. More is a hub for Manual, History, Tracking and Recipient Activity.
  const aliases = { finance: "payments", share: "send" };
  name = aliases[name] || name;
  const morePages = ["more", "manual", "history", "tracking", "recipients"];
  const financePages = ["payments", "paid-history", "refunds"];
  const activeGroup = morePages.includes(name) ? "more" : (financePages.includes(name) ? "payments" : name);

  document.querySelectorAll(".page").forEach(x =>
    x.classList.toggle("active", x.id === name)
  );
  document.querySelectorAll(".tabbar button").forEach(x =>
    x.classList.toggle("active", x.dataset.page === activeGroup)
  );
  document.querySelectorAll(".group-subnav button[data-page]").forEach(x =>
    x.classList.toggle("active", x.dataset.page === name)
  );

  if (name === "contacts") renderContacts();
  if (name === "products") renderProducts();
  if (name === "send") renderSendLists();
  if (name === "manual") renderTracking();
  if (name === "history") renderHistory();
  if (name === "tracking") renderTracking();
  if ((name === "payments" || name === "paid-history") && typeof window.renderPayments === "function") window.renderPayments();
  if (name === "refunds" && typeof window.renderRefunds === "function") window.renderRefunds();
  if (name === "recipients" && typeof window.renderRecipientsTab === "function") window.renderRecipientsTab();

  updateStats();
  window.scrollTo(0, 0);
}
window.showPage = showPage;

document.querySelectorAll(".tabbar button,[data-page]").forEach(b =>
  b.addEventListener("click", () => showPage(b.dataset.page))
);

/* =========================
   MODAL
========================= */

function openModal(title, html, submit) {
  $("modalTitle").textContent = title;
  $("modalForm").innerHTML =
    html + '<button class="primary big" type="submit">Save</button>';

  $("modal").hidden = false;

  $("modalForm").onsubmit = async e => {
    e.preventDefault();

    await submit(new FormData(e.target));

    $("modal").hidden = true;
    save();

    const active =
      document.querySelector(".page.active")?.id || "dashboard";

    showPage(active);
  };
}

$("closeModal").onclick = () => {
  $("modal").hidden = true;
};

/* =========================
   CONTACT MANAGEMENT
========================= */

function addContact(x) {
  x = x || {
    name: "",
    phone: "",
    category: "General",
    amazonProfileUrl: ""
  };

  openModal(
    x.id ? "Edit Contact" : "Add Contact",
    `
      <label>Name
        <input name="name" required value="${esc(x.name)}">
      </label>

      <label>WhatsApp Number (with country code)
        <input
          name="phone"
          required
          inputmode="tel"
          placeholder="919876543210"
          value="${esc(x.phone)}"
        >
      </label>

      <label>UPI ID
        <input name="upiId" inputmode="email" placeholder="name@upi" value="${esc(x.upiId || "")}">
        <small class="muted">Used to prefill payment requests from the Payments tab. Verify the UPI ID before paying.</small>
      </label>

      <label>Amazon Profile Link
        <div class="amazon-profile-input-row">
          <input
            name="amazonProfileUrl"
            id="amazonProfileUrlInput"
            type="url"
            inputmode="url"
            placeholder="https://amzn.in/d/... or https://www.amazon.in/gp/profile/..."
            value="${esc(x.amazonProfileUrl || x.amazonProfile || "")}" 
          >
          <button class="mini amazon-copy-icon" type="button" onclick="copyAmazonProfileInput()" aria-label="Copy Amazon profile link" title="Copy link">📋</button>
        </div>
        <small class="muted">Paste the contact’s original public Amazon profile link, including amzn.in short links. Use the copy icon to copy the link in this field.</small>
      </label>

      <label>Category
        <input
          name="category"
          value="${esc(x.category || "General")}"
        >
      </label>
    `,
    f => {
      const obj = {
        id: x.id || uid(),
        name: f.get("name").trim(),
        phone: f.get("phone").replace(/\D/g, ""),
        category: f.get("category").trim() || "General",
        amazonProfileUrl: String(f.get("amazonProfileUrl") || "").trim(),
        upiId: String(f.get("upiId") || "").trim()
      };

      if (obj.amazonProfileUrl) {
        try {
          const profileUrl = new URL(obj.amazonProfileUrl);
          const host = profileUrl.hostname.toLowerCase();
          const isAmazonHost = /(^|\.)amazon\.(in|com|co\.uk|ca|com\.au|de|fr|it|es|co\.jp|com\.mx|com\.br|nl|sg|ae|sa|se|pl|tr)$/i.test(host);
          const isAmazonShortHost = /(^|\.)(amzn\.in|amzn\.to)$/i.test(host);
          if (profileUrl.protocol !== "https:" || (!isAmazonHost && !isAmazonShortHost)) {
            alert("Please enter an HTTPS Amazon profile link. Amazon short links such as https://amzn.in/d/... are also accepted.");
            return;
          }
        } catch (_) {
          alert("Please enter a valid Amazon profile URL.");
          return;
        }
      }

      if (obj.phone.length < 10) {
        alert("Please enter a valid number including country code.");
        return;
      }

      const i = state.contacts.findIndex(c => c.id === obj.id);

      if (i >= 0) {
        state.contacts[i] = obj;
      } else {
        state.contacts.push(obj);
      }
    }
  );
}

function productLinkTotal(product) {
  const prices = Array.isArray(product?.links) ? product.links : [];
  const total = prices.reduce((sum, link) => sum + Math.max(0, Number(String(link.price ?? "").replace(/,/g, "")) || 0), 0);
  return total > 0 ? total : Math.max(0, Number(product?.price) || 0);
}

/* =========================
   PRODUCT MANAGEMENT
========================= */

function addProduct(x) {
  x = x || {
    name: "", brand: "", productType: "", description: "", price: "",
    platform: "Amazon", link: "", links: [], allottedQty: 0,
    quantityUnit: "units", dealStartDate: new Date().toISOString().slice(0,10), dealEndDate: ""
  };

  x.brand = x.brand || x.name || "";
  const existingLinks = Array.isArray(x.links) && x.links.length
    ? x.links.map(v => ({ productType: v.productType || x.productType || "", description: v.description || "", price: v.price ?? "", link: v.link || "" }))
    : [{ productType: x.productType || "", description: x.description || "", price: x.price || "", link: x.link || "" }];

  const linkRows = rows => rows.map((v, i) => `
    <div class="product-link-row" data-product-link-row>
      <div class="product-link-row-head">
        <b>Product link ${i + 1}</b>
        <button type="button" class="secondary small" data-remove-product-link ${rows.length === 1 ? "disabled" : ""} ${rows.length === 1 ? "aria-disabled=\"true\"" : ""}>Remove</button>
      </div>
      <label>Product Type
        <input name="variantProductType" required placeholder="e.g. Shoes" value="${esc(v.productType)}">
      </label>
      <label>Price (₹)
        <input name="variantPrice" inputmode="decimal" placeholder="e.g. 999" value="${esc(v.price)}">
      </label>
      <label class="wide">Description
        <input name="variantDescription" placeholder="Description for this link/type" value="${esc(v.description || "")}">
      </label>
      <label class="wide">Product Link
        <input name="variantLink" type="url" required placeholder="https://..." value="${esc(v.link)}">
      </label>
    </div>`).join("");

  openModal(
    x.id ? "Edit Product" : "Add Product",
    `
      <div class="product-form-grid">
        <label>Brand Name
          <input name="brand" required placeholder="e.g. Nike" value="${esc(x.brand)}">
        </label>
        <label>Platform
          <select name="platform">
            ${["Amazon", "Flipkart", "Nykaa", "Myntra", "Other"].map(v => `<option ${x.platform === v ? "selected" : ""}>${v}</option>`).join("")}
          </select>
        </label>
        <label>Allotted Quantity
          <input name="allottedQty" type="number" min="0" step="any" required value="${esc(x.allottedQty ?? 0)}">
        </label>
        <label>Quantity Unit
          <input name="quantityUnit" placeholder="units, pieces, packs" value="${esc(x.quantityUnit || "units")}">
        </label>
        <label>Deal Start Date
          <input name="dealStartDate" type="date" value="${esc(x.dealStartDate || "")}">
        </label>
        <label>Deal End Date
          <input name="dealEndDate" type="date" value="${esc(x.dealEndDate || "")}">
        </label>
      </div>
      <section class="product-links-editor">
        <div class="product-links-title">
          <div><h3>Product links</h3><p class="hint">Add a separate type, price and link for each option.</p></div>
          <button type="button" class="primary" id="addProductLinkRow">+ Add link</button>
        </div>
        <div id="productLinkRows">${linkRows(existingLinks)}</div>
      </section>
      <p class="hint">Each share record allocates one unit. Product Ordered is tracked separately. Existing products and share history will be preserved.</p>
    `,
    f => {
      const brand = f.get("brand").trim();
      const allottedQty = Number(f.get("allottedQty"));
      if (!Number.isFinite(allottedQty) || allottedQty < 0) {
        alert("Enter a valid allotted quantity."); return;
      }
      const types = f.getAll("variantProductType");
      const prices = f.getAll("variantPrice");
      const descriptions = f.getAll("variantDescription");
      const urls = f.getAll("variantLink");
      const links = urls.map((link, i) => ({
        productType: String(types[i] || "").trim(),
        description: String(descriptions[i] || "").trim(),
        price: String(prices[i] || "").trim(),
        link: String(link || "").trim()
      })).filter(v => v.productType || v.price || v.link);
      if (!links.length || links.some(v => !v.productType || !v.link)) {
        alert("Each product link needs a product type and a valid link. Remove any unused rows."); return;
      }
      const primary = links[0];
      const obj = {
        ...x, id: x.id || uid(), name: brand, brand,
        productType: primary.productType,
        description: primary.description || "",
        price: primary.price,
        platform: f.get("platform"),
        link: primary.link,
        links,
        allottedQty,
        quantityUnit: f.get("quantityUnit").trim() || "units",
        dealStartDate: f.get("dealStartDate") || "",
        dealEndDate: f.get("dealEndDate") || "",
        createdAt: x.createdAt || new Date().toISOString()
      };
      if (obj.dealStartDate && obj.dealEndDate && obj.dealEndDate < obj.dealStartDate) {
        alert("Deal end date cannot be before the start date."); return;
      }
      const i = state.products.findIndex(p => p.id === obj.id);
      if (i >= 0) state.products[i] = { ...state.products[i], ...obj };
      else state.products.unshift(obj);
    }
  );

  const rowsEl = document.getElementById("productLinkRows");
  const refreshRemoveButtons = () => {
    const rows = [...rowsEl.querySelectorAll("[data-product-link-row]")];
    rows.forEach((row, i) => {
      row.querySelector("b").textContent = `Product link ${i + 1}`;
      const btn = row.querySelector("[data-remove-product-link]");
      btn.disabled = rows.length === 1;
      btn.setAttribute("aria-disabled", rows.length === 1 ? "true" : "false");
    });
  };
  document.getElementById("addProductLinkRow").addEventListener("click", () => {
    const row = document.createElement("div");
    row.className = "product-link-row";
    row.setAttribute("data-product-link-row", "");
    row.innerHTML = `<div class="product-link-row-head"><b>Product link</b><button type="button" class="secondary small" data-remove-product-link>Remove</button></div><label>Product Type<input name="variantProductType" required placeholder="e.g. Shoes"></label><label>Price (₹)<input name="variantPrice" inputmode="decimal" placeholder="e.g. 999"></label><label class="wide">Description<input name="variantDescription" placeholder="Description for this link/type"></label><label class="wide">Product Link<input name="variantLink" type="url" required placeholder="https://..."></label>`;
    rowsEl.appendChild(row); refreshRemoveButtons();
    row.querySelector('input[name="variantProductType"]').focus();
  });
  rowsEl.addEventListener("click", e => {
    const btn = e.target.closest("[data-remove-product-link]");
    if (!btn || btn.disabled) return;
    btn.closest("[data-product-link-row]").remove(); refreshRemoveButtons();
  });
}

$("addContact").onclick = () => addContact();
$("addProduct").onclick = () => addProduct();

function bindItemActions(type) {
  const container = type === "contacts" ? $("contactsList") : $("productsList");
  if (!container) return;
  container.querySelectorAll("[data-edit]").forEach(button => {
    button.onclick = () => {
      const list = type === "contacts" ? state.contacts : state.products;
      const record = list.find(x => String(x.id) === String(button.dataset.edit));
      if (record) (type === "contacts" ? addContact : addProduct)(record);
    };
  });
  container.querySelectorAll("[data-delete]").forEach(button => {
    button.onclick = () => {
      const id = button.dataset.delete;
      if (type === "contacts") {
        const contact = state.contacts.find(x => String(x.id) === String(id));
        if (!contact || !confirm(`Delete contact “${contact.name}”? Existing history will be retained.`)) return;
        state.contacts = state.contacts.filter(x => String(x.id) !== String(id));
        selectedContacts.delete(String(id));
      } else {
        const product = state.products.find(x => String(x.id) === String(id));
        if (!product || !confirm(`Delete product “${product.name || product.brand}”? Its old share records remain in History, but will be excluded from current reports.`)) return;
        state.products = state.products.filter(x => String(x.id) !== String(id));
        selectedProducts.delete(String(id));
      }
      save();
      renderContacts(); renderProducts(); renderSendLists(); renderHistory(); renderTracking();
    };
  });
}

async function copyAmazonProfileInput() {
  const input = document.getElementById("amazonProfileUrlInput");
  const url = String(input?.value || "").trim();
  if (!url) {
    alert("Paste an Amazon profile link first.");
    input?.focus();
    return;
  }
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(url);
    } else {
      const field = document.createElement("textarea");
      field.value = url;
      field.setAttribute("readonly", "");
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.appendChild(field);
      field.select();
      const copied = document.execCommand("copy");
      field.remove();
      if (!copied) throw new Error("Copy unavailable");
    }
    const button = document.querySelector(".amazon-copy-icon");
    if (button) {
      const old = button.textContent;
      button.textContent = "✓";
      button.setAttribute("aria-label", "Link copied");
      setTimeout(() => { if (button.isConnected) { button.textContent = old; button.setAttribute("aria-label", "Copy Amazon profile link"); } }, 1400);
    }
  } catch (_) {
    window.prompt("Copy Amazon profile link:", url);
  }
}

function renderContacts() {
  const totalContactCount = $("totalContactCount");
  if (totalContactCount) totalContactCount.textContent = state.contacts.length.toLocaleString("en-IN");
  const q = ($("contactSearch")?.value || "").toLowerCase().trim();
  const sortMode = $("contactSort")?.value || "name";

  // Read payments once per redraw (not once per contact).
  const allPayments=(JSON.parse(localStorage.getItem(KEY)||"{}").activity||[]).filter(r=>r?.type==="dd_payment"&&r.payment).map(r=>r.payment);

  // Match share history by contact ID, with phone fallback for older records.
  const getContactStats = contact => {
    const phone = String(contact.phone || "").replace(/\D/g, "");
    const rows = (state.shares || []).filter(share =>
      String(share.contactId || "") === String(contact.id) ||
      (!share.contactId && phone && String(share.phone || "").replace(/\D/g, "") === phone)
    );
    const paymentRows=allPayments.filter(r=>String(r.contactId)===String(contact.id));
    const paidRows=paymentRows.filter(r=>r.status==="Paid");
    const paidAmount=paidRows.reduce((sum,r)=>sum+Math.max(0,Number(r.amount)||0),0);
    return { shared: rows.length, ordered: rows.filter(row => Boolean(row.ordered)).length, paidCount:paidRows.length, paidAmount };
  };

  const a = state.contacts
    .filter(x => `${x.name || ""} ${x.phone || ""} ${x.category || ""}`.toLowerCase().includes(q))
    .map(contact => ({ contact, stats: getContactStats(contact) }));

  a.sort((left, right) => {
    if (sortMode === "ordered-desc") return right.stats.ordered - left.stats.ordered || String(left.contact.name || "").localeCompare(String(right.contact.name || ""), undefined, { sensitivity: "base" });
    if (sortMode === "ordered-asc") return left.stats.ordered - right.stats.ordered || String(left.contact.name || "").localeCompare(String(right.contact.name || ""), undefined, { sensitivity: "base" });
    if (sortMode === "shared-desc") return right.stats.shared - left.stats.shared || String(left.contact.name || "").localeCompare(String(right.contact.name || ""), undefined, { sensitivity: "base" });
    if (sortMode === "shared-asc") return left.stats.shared - right.stats.shared || String(left.contact.name || "").localeCompare(String(right.contact.name || ""), undefined, { sensitivity: "base" });
    if (sortMode === "name-desc") return String(right.contact.name || "").localeCompare(String(left.contact.name || ""), undefined, { sensitivity: "base" });
    return String(left.contact.name || "").localeCompare(String(right.contact.name || ""), undefined, { sensitivity: "base" });
  });

  const html = a.length
    ? a.map(({ contact: x, stats }) => `
      <div class="item contact-list-item">
        <div class="contact-main">
          <h3>${esc(x.name)}</h3>
          <p>WhatsApp: ${esc(x.phone)}</p>
          ${x.category ? `<p>${esc(x.category)}</p>` : ""}
          ${x.amazonProfileUrl || x.amazonProfile ? `<div class="amazon-profile-actions"><a class="mini amazon-profile-link" href="${esc(x.amazonProfileUrl || x.amazonProfile)}" target="_blank" rel="noopener noreferrer">View Amazon Profile ↗</a><button class="mini" type="button" data-copy-amazon="${esc(x.id)}">Copy Profile Link</button></div>` : `<p class="amazon-profile-missing">Amazon profile link not added</p>`}
          <div class="actions contact-actions">
            <button class="mini" type="button" data-person="${x.id}">Person card</button>
            <button class="mini" data-timeline="${x.id}">Timeline</button>
            <button class="mini" data-edit="${x.id}">Edit</button>
            <button class="mini" data-delete="${x.id}">Delete</button>
          </div>
        </div>
        <div class="contact-product-stats" aria-label="${stats.shared} products shared, ${stats.ordered} ordered">
          <span class="contact-shared-count"><strong>${stats.shared}</strong><small>Shared</small></span>
          <span class="contact-ordered-count"><strong>${stats.ordered}</strong><small>Ordered</small></span>
          <span class="contact-paid-count"><strong>${stats.paidCount}</strong><small>Paid lines</small></span>
          <span class="contact-paid-total"><strong>₹${stats.paidAmount.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2})}</strong><small>Paid amount</small></span>
        </div>
      </div>
    `).join("")
    : `<div class="empty">${q ? "No contacts match this search." : "No contacts yet. Add one or import a CSV."}</div>`;

  // Leave the list alone if nothing changed, so the scroll position stays put.
  const list = $("contactsList");
  if (list.ddHtml === html && list.firstElementChild) return;
  const scrollY = window.scrollY;
  list.style.minHeight = list.offsetHeight + "px";
  list.innerHTML = list.ddHtml = html;
  window.scrollTo(0, scrollY);
  requestAnimationFrame(() => { list.style.minHeight = ""; });

  bindItemActions("contacts");
  document.querySelectorAll("[data-timeline]").forEach(button => {
    button.onclick = () => openContactTimeline(button.dataset.timeline);
  });
  document.querySelectorAll("[data-copy-amazon]").forEach(button => {
    button.onclick = async () => {
      const contact = state.contacts.find(c => String(c.id) === String(button.dataset.copyAmazon));
      const url = String(contact?.amazonProfileUrl || contact?.amazonProfile || "").trim();
      if (!url) return;
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(url);
        } else {
          const field = document.createElement("textarea");
          field.value = url; field.setAttribute("readonly", "");
          field.style.position = "fixed"; field.style.opacity = "0";
          document.body.appendChild(field); field.select();
          const copied = document.execCommand("copy"); field.remove();
          if (!copied) throw new Error("Copy unavailable");
        }
        const old = button.textContent;
        button.textContent = "Copied ✓";
        setTimeout(() => { if (button.isConnected) button.textContent = old; }, 1400);
      } catch (_) {
        window.prompt("Copy Amazon profile link:", url);
      }
    };
  });
}

function openContactTimeline(contactId) {
  const contact = state.contacts.find(c => String(c.id) === String(contactId));
  if (!contact) return;
  const rows = state.shares
    .filter(s => String(s.contactId) === String(contact.id) ||
      (!s.contactId && s.phone && String(s.phone).replace(/\D/g, "") === String(contact.phone || "").replace(/\D/g, "")))
    .sort((a,b) => Number(b.time || 0) - Number(a.time || 0));
  const paymentActivity=(()=>{try{return (JSON.parse(localStorage.getItem("dealDhamakaAgentV2")||"{}").activity||[]).filter(r=>r?.type==="dd_payment"&&r.payment&&String(r.payment.contactId)===String(contact.id)).map(r=>r.payment);}catch(_){return [];}})();
  const paidRows=paymentActivity.filter(r=>r.status==="Paid").sort((x,y)=>new Date(y.paidAt||0)-new Date(x.paidAt||0));
  const paidGroups=new Map();
  paidRows.forEach(r=>{const dt=new Date(r.paidAt||r.importedAt||Date.now()),legacy=dt.toISOString().slice(0,16),batch=String(r.paymentBatchId||("legacy-"+contact.id+"-"+legacy));if(!paidGroups.has(batch))paidGroups.set(batch,{batch,items:[],paidAt:r.paidAt||r.importedAt||""});paidGroups.get(batch).items.push(r);});
  const paidReceiptCards=[...paidGroups.values()].sort((x,y)=>new Date(y.paidAt)-new Date(x.paidAt));
  const orderedCount = rows.filter(r => r.ordered).length;
  const pendingCount = rows.length - orderedCount;
  const reviewCount = rows.filter(r => (r.reviewStatus || "pending") !== "done").length;
  const overlay = document.createElement("div");
  overlay.className = "contact-timeline-overlay";
  overlay.innerHTML = `
    <section class="contact-timeline-panel" role="dialog" aria-modal="true" aria-label="Recipient timeline">
      <header class="ct-head">
        <div><div class="ct-kicker">DEAL DHAMAKA · RECIPIENT HISTORY</div><h2>${esc(contact.name)} · Timeline</h2>
        <p>${esc(contact.phone || "")} ${contact.category ? "· " + esc(contact.category) : ""}</p></div>
        <button type="button" class="ct-close" aria-label="Close timeline">×</button>
      </header>
      <div class="ct-kpis">
        <div class="ct-kpi blue"><strong>${rows.length}</strong><span>Shared</span></div>
        <div class="ct-kpi green"><strong>${orderedCount}</strong><span>Ordered</span></div>
        <div class="ct-kpi amber"><strong>${pendingCount}</strong><span>Pending</span></div>
        <div class="ct-kpi purple"><strong>${reviewCount}</strong><span>Review pending</span></div>
        <div class="ct-kpi amber"><strong>${rows.filter(r => r.refunded).length}</strong><span>Refunded</span></div>
      </div>
      <div class="ct-controls"><input class="ct-search" type="search" placeholder="Filter by product or status" aria-label="Filter timeline"><select class="ct-product-filter" aria-label="Filter by product"><option value="">All products</option>${[...new Set(rows.map(r => r.productName || r.brand || "Unknown product"))].map(n => `<option>${esc(n)}</option>`).join("")}</select></div>
      <div class="ct-table-wrap"><table class="ct-table"><thead><tr><th>📅 Date</th><th>🛍️ Product</th><th>↗ Shared</th><th>✓ Ordered</th><th>₹ Amt refunded</th></tr></thead><tbody>
      ${rows.length ? rows.map(r => {
        const product = state.products.find(p => String(p.id) === String(r.productId));
        const date = r.time ? new Date(Number(r.time)) : null;
        const review = r.reviewStatus || "pending";
        return `<tr data-share-row="${esc(r.id)}" data-product-name="${esc(r.productName || r.brand || "Unknown product")}" data-search="${esc([r.productName,r.brand,r.productType,r.status,r.ordered ? "ordered" : "pending",review].join(" ").toLowerCase())}">
          <td><strong>${date && !isNaN(date) ? date.toLocaleDateString("en-IN", {day:"2-digit",month:"short",year:"numeric"}) : "—"}</strong><small>${date && !isNaN(date) ? date.toLocaleTimeString("en-IN", {hour:"2-digit",minute:"2-digit"}) : ""}</small></td>
          <td class="ct-product-cell"><span class="ct-brand-pill">${esc(r.brand || product?.brand || "Deal")}</span><strong>${esc(r.productName || product?.name || "Unknown product")}</strong><small>Review: <select class="ct-edit-review ct-review-inline" data-share-id="${esc(r.id)}" aria-label="Review status for ${esc(r.productName || r.brand)}"><option value="pending" ${review !== "done" ? "selected" : ""}>Pending</option><option value="done" ${review === "done" ? "selected" : ""}>Done</option></select></small></td>
          <td><span class="ct-shared-badge"><span class="ct-shared-check">✓</span> Shared</span><small>${date && !isNaN(date) ? date.toLocaleTimeString("en-IN", {hour:"2-digit",minute:"2-digit"}) : "Time not recorded"}</small></td>
          <td><select class="ct-edit-order ${r.ordered ? "is-ordered" : "is-pending"}" data-share-id="${esc(r.id)}" aria-label="Order status for ${esc(r.productName || r.brand)}"><option value="pending" ${!r.ordered ? "selected" : ""}>⏳ Pending</option><option value="ordered" ${r.ordered ? "selected" : ""}>✓ Ordered</option></select><small>${r.orderedAt ? new Date(r.orderedAt).toLocaleDateString("en-IN", {day:"2-digit",month:"short"}) : "Update status above"}</small></td>
          <td><span class="ct-refund-amount ${r.refunded ? "is-refunded" : ""}">${r.refunded ? "₹" + Number(r.refundAmount ?? r.priceSnapshot ?? product?.price ?? 0).toLocaleString("en-IN") : "—"}</span><small>${r.refunded ? "Refunded" : "Not refunded"}</small></td>
        </tr>`;
      }).join("") : '<tr><td colspan="5" class="ct-empty">No saved share history for this recipient yet.</td></tr>'}
      </tbody></table></div>
      <section class="ct-paid-history"><h3>Payment receipts</h3>${paidReceiptCards.length?paidReceiptCards.map((g,i)=>{const gross=g.items.reduce((s,r)=>s+Number(r.amount||0),0),charges=g.items.reduce((s,r)=>{const n=Number(r.amount)||0;return s+(Number.isFinite(Number(r.appliedCharge))?Number(r.appliedCharge):(r.chargeEnabled===false?0:(n>=1&&n<=500?5:n>500&&n<=1000?10:n>1000?20:0)));},0),d=new Date(g.paidAt||Date.now()),brands=g.items.map(r=>`${esc(r.brandName||r.productName||"Brand")} ₹${Number(r.amount||0).toLocaleString("en-IN")}`).join(" · ");return `<div class="ct-paid-receipt"><b>${i===0?"Latest paid":"Previous receipt"} · ${d.toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"})} ${d.toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"})}</b><p>${brands}</p><small>${g.items.length} brand(s) · Total ₹${gross.toLocaleString("en-IN",{minimumFractionDigits:2})} · Charges ₹${charges.toFixed(2)} · Net ₹${(gross-charges).toLocaleString("en-IN",{minimumFractionDigits:2})}</small><button type="button" class="mini ct-share-payment" data-paid-batch="${esc(g.batch)}">Share this receipt</button></div>`;}).join(""):'<p class="ct-empty">No paid receipts for this contact yet.</p>'}</section>
      <footer class="ct-foot">Changes save automatically. “Shared” means the app opened WhatsApp; it does not confirm message delivery.</footer>
    </section>`;
  document.body.appendChild(overlay);
  const close = () => overlay.remove();
  overlay.querySelector(".ct-close").onclick = close;
  overlay.querySelectorAll(".ct-share-payment").forEach(button=>button.addEventListener("click",()=>{if(typeof window.sharePaymentReceipt==="function")window.sharePaymentReceipt(button.dataset.paidBatch);else alert("Open the Payments tab once, then retry sharing this receipt.");}));
  overlay.addEventListener("click", e => { if (e.target === overlay) close(); });
  const applyFilters = () => {
    const q = overlay.querySelector(".ct-search").value.trim().toLowerCase();
    const product = overlay.querySelector(".ct-product-filter").value;
    overlay.querySelectorAll("[data-share-row]").forEach(row => {
      row.hidden = !(row.dataset.search.includes(q) && (!product || row.dataset.productName === product));
    });
  };
  overlay.querySelector(".ct-search").addEventListener("input", applyFilters);
  overlay.querySelector(".ct-product-filter").addEventListener("change", applyFilters);
  overlay.querySelectorAll(".ct-edit-order").forEach(select => select.addEventListener("change", () => {
    const record = state.shares.find(r => String(r.id) === String(select.dataset.shareId));
    if (!record) return;
    record.ordered = select.value === "ordered";
    record.orderedAt = record.ordered ? (record.orderedAt || new Date().toISOString()) : "";
    save(); renderHistory(); renderTracking(); openContactTimeline(contactId); overlay.remove();
  }));
  overlay.querySelectorAll(".ct-edit-review").forEach(select => select.addEventListener("change", () => {
    const record = state.shares.find(r => String(r.id) === String(select.dataset.shareId));
    if (!record) return;
    record.reviewStatus = select.value;
    record.reviewUpdatedAt = new Date().toISOString();
    save(); renderHistory(); renderTracking(); openContactTimeline(contactId); overlay.remove();
  }));
}

let productDealFilter = "active";

function ensureProductDealFilter() {
  if (document.getElementById("productDealFilter")) return;

  const search = $("productSearch");
  if (!search || !search.parentNode) return;

  const panel = document.createElement("div");
  panel.id = "productDealFilter";
  panel.className = "card";
  panel.style.margin = "12px 0";

  panel.innerHTML = `
    <h3 style="margin-top:0">Deal Status</h3>

    <div style="display:flex;gap:14px;flex-wrap:wrap">
      <label>
        <input type="radio"
          name="productDealStatus"
          value="active" checked>
        Active Deals
      </label>

      <label>
        <input type="radio"
          name="productDealStatus"
          value="closed">
        Closed Deals
      </label>

      <label>
        <input type="radio"
          name="productDealStatus"
          value="all">
        All Deals
      </label>
    </div>
  `;

  search.insertAdjacentElement("afterend", panel);
  const overview = document.createElement("div");
  overview.id = "productDealOverview";
  overview.className = "card deal-overview";
  panel.insertAdjacentElement("afterend", overview);

  panel.querySelectorAll(
    'input[name="productDealStatus"]'
  ).forEach(radio => {
    radio.addEventListener("change", () => {
      productDealFilter = radio.value;
      renderProducts();
    });
  });
}

function renderProducts() {
  ensureProductDealFilter();

  const q = $("productSearch").value.toLowerCase();

  const products = [...state.products].sort((a,b) => {
    const ad = String(a.createdAt || a.dealStartDate || "");
    const bd = String(b.createdAt || b.dealStartDate || "");
    return bd.localeCompare(ad);
  }).filter(product => {
    const text = (
      product.name + " " +
      product.brand + " " +
      product.productType + " " +
      product.platform + " " +
      product.link + " " +
      (Array.isArray(product.links) ? product.links.map(v => [v.productType, v.price, v.link].join(" ")).join(" ") : "")
    ).toLowerCase();

    const matchesSearch = text.includes(q);
    const status = product.dealStatus === "closed"
      ? "closed"
      : "active";

    const matchesStatus =
      productDealFilter === "all" ||
      productDealFilter === status;

    return matchesSearch && matchesStatus;
  });

  $("productsList").innerHTML = products.length
    ? products.map(product => {
        const t = productTotals(product.id);
        const closed = product.dealStatus === "closed";

        return `
          <div class="item">
            <div>
              <h3>${esc(product.name)}</h3>

              <p>
                <b>${esc(product.brand || "No brand")}</b>
                · ${esc(product.productType || "No type")}
              </p>

              <p>
                ${esc(product.platform)}
                ${(() => {
                  const priceVariants = Array.isArray(product.links) && product.links.length
                    ? product.links
                    : [{ price: product.price }];
                  const totalVariantPrice = priceVariants.reduce((sum, variant) => {
                    const amount = Number(String(variant.price ?? "").replace(/[,₹\s]/g, ""));
                    return sum + (Number.isFinite(amount) && amount > 0 ? amount : 0);
                  }, 0);
                  const pricedVariants = priceVariants.filter(variant => {
                    const amount = Number(String(variant.price ?? "").replace(/[,₹\s]/g, ""));
                    return Number.isFinite(amount) && amount > 0;
                  }).length;
                  return pricedVariants > 1
                    ? " · Total of " + pricedVariants + " options: ₹" + totalVariantPrice.toLocaleString("en-IN", { maximumFractionDigits: 2 })
                    : (pricedVariants === 1 ? " · ₹" + totalVariantPrice.toLocaleString("en-IN", { maximumFractionDigits: 2 }) : "");
                })()}
              </p>

              ${(Array.isArray(product.links) && product.links.length ? product.links : [{productType: product.productType, price: product.price, link: product.link}]).map((v, i) => `<p><b>${esc(product.brand || product.name || "Brand")} - ${esc(v.productType || "Product type")}</b>${v.price ? " · ₹" + esc(v.price) : ""}${v.description ? `<br>${esc(v.description)}` : ""}<br><a href="${esc(v.link || "#")}" target="_blank" rel="noopener">${esc(v.link || "No link")}</a></p>`).join("")}
              <p><b>Deal dates:</b> ${esc(product.dealStartDate || "Not set")} → ${esc(product.dealEndDate || "No end date")}</p>

              <p>
                <b>Allotted:</b>
                ${formatQuantity(t.allotted)} ${esc(t.unit)}
                · <b>Shared:</b> ${t.shared}
                · <b>Ordered:</b> ${t.ordered}
              </p>

              <p>
                <b>Pending Allotted:</b>
                ${formatQuantity(t.pendingAllotted)}
                · <b>Pending Ordered:</b>
                ${t.pendingOrdered}
                · <b>Available:</b>
                ${formatQuantity(t.available)} ${esc(t.unit)}
              </p>

              ${t.shortage
                ? `<p class="hint">
                    Over-allocated by
                    ${formatQuantity(t.shortage)} unit(s).
                  </p>`
                : ""}

              <p>
                <b>Status:</b>
                ${closed ? "Closed Deal" : "Active Deal"}
              </p>
            </div>

            <div class="actions">
              <button class="mini" type="button" data-copy="${product.id}">Copy</button>

              <button class="mini"
                data-edit="${product.id}">Edit</button>

              <button class="mini"
                data-delete="${product.id}">Delete</button>

              <button class="mini"
                data-deal-status="${product.id}"
                data-next-status="${closed ? "active" : "closed"}">
                ${closed ? "Reopen Deal" : "Close Deal"}
              </button>
            </div>
          </div>
        `;
      }).join("")
    : state.products.length
      ? '<div class="empty">No products match this status and search.</div>'
      : '<div class="empty">No products yet. Add one or import a CSV.</div>';

  bindItemActions("products");
  const overview = $("productDealOverview");
  if (overview) {
    const active = state.products.filter(p => p.dealStatus !== "closed").length;
    const closedCount = state.products.filter(p => p.dealStatus === "closed").length;
    const ordered = state.products.reduce((n,p) => n + productTotals(p.id).ordered, 0);
    const pending = state.products.reduce((n,p) => n + productTotals(p.id).pendingOrdered, 0);
    const shares = state.shares.filter(s => state.products.some(p => String(p.id) === String(s.productId))).length;
    overview.innerHTML = `<h3>Deal Overview</h3><div class="deal-overview-grid"><div><b>${active}</b><span>Active deals</span></div><div><b>${closedCount}</b><span>Closed deals</span></div><div><b>${shares}</b><span>Share attempts</span></div><div><b>${ordered}</b><span>Products ordered</span></div><div><b>${pending}</b><span>Pending orders</span></div></div>`;
  }

  document.querySelectorAll("[data-deal-status]")
    .forEach(button => {
      button.onclick = () => {
        const product = state.products.find(
          p => String(p.id) === button.dataset.dealStatus
        );

        if (!product) return;

        const nextStatus = button.dataset.nextStatus;

        const message = nextStatus === "closed"
          ? "Mark this deal as Closed? It will be hidden from Active Deals."
          : "Reopen this deal as Active?";

        if (!confirm(message)) return;

        product.dealStatus = nextStatus;
        save();
        renderProducts();
        renderInventoryOverview();
        if (typeof renderAnalyticsDashboard === "function") renderAnalyticsDashboard();
      };
    });
}


$("contactSearch").oninput = renderContacts;
if ($("contactSort")) $("contactSort").onchange = renderContacts;
$("productSearch").oninput = renderProducts;
$("historySearch").oninput = renderHistory;

/* =========================
   TRACKING STYLES
========================= */

const quantityStyle = document.createElement("style");

quantityStyle.textContent = `
  .tracking-filter-search {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    margin: 0 0 8px;
    padding: 10px 12px;
    border: 1px solid var(--border, #d0d5dd);
    border-radius: 8px;
    font: inherit;
    background: var(--surface, #fff);
    color: inherit;
  }

  .tracking-filter-options {
    max-height: 240px;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
  }

  .filter-option[hidden] {
    display: none !important;
  }

  .tracking-filter-no-results {
    margin: 8px 0;
    color: var(--muted);
    font-size: 13px;
  }

  .recipient-count-total {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 0 2px;
    margin-top: 8px;
    border-top: 2px solid var(--border, #dedede);
    font-weight: 800;
  }
  .quantity-entry-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
    margin-top: 12px;
  }

  .quantity-entry-grid label {
    font-size: 13px;
    font-weight: 700;
  }

  .quantity-entry-grid input {
    width: 100%;
    min-width: 0;
    margin-top: 6px;
  }

  #inventoryOverview .stats {
    margin: 12px 0;
  }

  .status-table-wrap {
    width: 100%;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
  }

  .status-table {
    width: 100%;
    min-width: 760px;
    border-collapse: collapse;
    font-size: 13px;
  }

  .status-table th,
  .status-table td {
    padding: 11px 8px;
    border-bottom: 1px solid #dedede;
  }

  .status-table th {
    text-align: right;
    white-space: nowrap;
  }

  .status-table th:first-child,
  .status-table td:first-child {
    text-align: left;
    min-width: 150px;
  }

  .status-table td {
    text-align: right;
  }

  .status-table tfoot {
    font-weight: 800;
  }

  .status-table tfoot td {
    border-top: 2px solid #999;
  }

  .status-table .over-allocation {
    display: block;
    color: #b42318;
    font-size: 11px;
  }

  @media (max-width: 380px) {
    .quantity-entry-grid {
      grid-template-columns: 1fr;
    }
  }
`;

document.head.appendChild(quantityStyle);

/* =========================
   WHATSAPP SHARE SELECTION
========================= */

function renderSendLists() {
  const cq = $("sendContactSearch").value.toLowerCase();
  const pq = $("sendProductSearch").value.toLowerCase();
  const brandFilter = $("sendBrandFilter")?.value || "";

  // Existing products without a status are considered active.
  // Only explicitly closed deals are hidden from the Send selector.
  const activeProducts = state.products.filter(
    p => p.dealStatus !== "closed"
  );

  const brands = [...new Set(activeProducts.map(p => String(p.brand || p.name || "").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  const brandSelect = $("sendBrandFilter");
  if (brandSelect) {
    const previousBrand = brandSelect.value;
    brandSelect.innerHTML = '<option value="">All brands</option>' + brands.map(b => `<option value="${esc(b)}">${esc(b)}</option>`).join("");
    brandSelect.value = brands.includes(brandFilter) ? brandFilter : "";
    if (previousBrand !== brandSelect.value && brandFilter && !brands.includes(brandFilter)) selectedProducts = new Set();
  }
  const brandProducts = activeProducts.filter(p => !brandFilter || String(p.brand || p.name || "").trim() === brandFilter);
  const activeProductIds = new Set(brandProducts.map(p => String(p.id)));

  // Keep selected products within the chosen brand so filters never conflict.
  selectedProducts = new Set(
    [...selectedProducts].map(String).filter(id => activeProductIds.has(id))
  );

  // Chronology: brand -> products -> contacts. Use robust matching so older
  // share records with missing IDs still prevent accidental duplicate shares.
  const selectedProductIds = [...selectedProducts];
  const relevantProductIds = selectedProductIds.length
    ? selectedProductIds
    : (brandFilter ? brandProducts.map(p => String(p.id)) : []);
  const eligibleContacts = getEligibleContactsForProducts(relevantProductIds);

  const eligibleContactIds = new Set(
    eligibleContacts.map(c => String(c.id))
  );

  // Deselect contacts who are no longer eligible after product selection changes.
  selectedContacts = new Set(
    [...selectedContacts].map(String).filter(id => eligibleContactIds.has(id))
  );

  $("sendProducts").innerHTML = brandProducts
    .filter(p =>
      (p.name + " " + p.brand + " " + p.productType)
        .toLowerCase()
        .includes(pq)
    )
    .map(p => {
      const t = productTotals(p.id);

      return `
        <label class="checkrow">
          <input
            type="checkbox"
            data-product="${p.id}"
            ${selectedProducts.has(String(p.id)) ? "checked" : ""}
          >
          <span>
            ${esc(p.name)}
            <small>
              ${esc(p.brand)} · ${esc(p.productType)} · ${esc(p.platform)}
              · Available: ${formatQuantity(t.available)}
            </small>
          </span>
        </label>
      `;
    }).join("") || '<div class="report-empty">No active deals found.</div>';

  $("sendContacts").innerHTML = eligibleContacts
    .filter(c => (c.name + " " + c.phone).toLowerCase().includes(cq))
    .map(c => `
      <label class="checkrow">
        <input
          type="checkbox"
          data-contact="${c.id}"
          ${selectedContacts.has(String(c.id)) ? "checked" : ""}
        >
        <span>
          ${esc(c.name)}
          <small>${esc(c.phone)}${(() => {
            const had = state.products.filter(p => selectedProducts.has(String(p.id)) && (hasSharedPair(c.id, p.id) || isReshareAllowed(c.id, p.id)));
            return had.length ? " · ⚠️ Already shared: " + esc(had.map(p => p.name || p.brand).join(", ")) : "";
          })()}</small>
        </span>
      </label>
    `).join("") || '<div class="report-empty">No eligible contacts found.</div>';

  let nonEligibleBox = $("sendNonEligible");
  if (!nonEligibleBox) {
    nonEligibleBox = document.createElement("section");
    nonEligibleBox.id = "sendNonEligible";
    nonEligibleBox.className = "card";
    $("sendContacts").insertAdjacentElement("afterend", nonEligibleBox);
  }
  const alreadySharedContacts = state.contacts.filter(c =>
    relevantProductIds.length &&
    relevantProductIds.every(pid => hasSharedPair(c.id, pid)) &&
    (c.name + " " + c.phone).toLowerCase().includes(cq)
  );
  nonEligibleBox.innerHTML = `
    <h3>Previously shared / Non-eligible contacts (${alreadySharedContacts.length})</h3>
    <p class="hint">Tick a contact to allow sharing the selected product(s) again. A new share is recorded separately and counts in all reports.</p>
    ${alreadySharedContacts.map(c => `
      <label class="checkrow">
        <input type="checkbox" data-reshare-contact="${esc(c.id)}">
        <span>${esc(c.name)}<small>${esc(c.phone)} · Already shared</small></span>
      </label>
    `).join("") || '<div class="report-empty">No previously shared contacts for this selection.</div>'}
  `;
  nonEligibleBox.querySelectorAll("[data-reshare-contact]").forEach(input => {
    input.onchange = () => {
      const contactId = String(input.dataset.reshareContact);
      relevantProductIds.forEach(productId => setReshareAllowed(contactId, productId, input.checked));
      if (input.checked) selectedContacts.add(contactId);
      else selectedContacts.delete(contactId);
      rebuildBatchFromSelections();
    };
  });

  document.querySelectorAll("#sendContacts [data-contact]").forEach(input => {
    input.onchange = () => {
      const id = String(input.dataset.contact);

      if (input.checked) selectedContacts.add(id);
      else selectedContacts.delete(id);

      rebuildBatchFromSelections();
    };
  });

  document.querySelectorAll("#sendProducts [data-product]").forEach(input => {
    input.onchange = () => {
      const id = String(input.dataset.product);

      if (input.checked) selectedProducts.add(id);
      else selectedProducts.delete(id);

      rebuildBatchFromSelections();
    };
  });

  updateBatchUI();
}

function rebuildBatchFromSelections() {
  batch = [];

  // Withdraw the "share again" permission from anyone no longer selected.
  let withdrawn = false;
  state.contacts.forEach(c => state.products.forEach(p => {
    if (!selectedContacts.has(String(c.id)) && isReshareAllowed(c.id, p.id)) {
      setReshareAllowed(c.id, p.id, false);
      withdrawn = true;
    }
  }));
  if (withdrawn) save();

  const activeProductIds = new Set(
    state.products
      .filter(p => p.dealStatus !== "closed")
      .map(p => String(p.id))
  );

  selectedContacts.forEach(contactId => {
    selectedProducts.forEach(productId => {
      if (
        activeProductIds.has(String(productId)) &&
        !hasSharedPair(contactId, productId)
      ) {
        batch.push({
          contactId: String(contactId),
          productId: String(productId)
        });
      }
    });
  });

  batchIndex = 0;
  renderSendLists();
  updateBatchUI();
}

$("allContacts").onclick = () => {
  if (!selectedProducts.size) {
    selectedContacts = new Set();
    rebuildBatchFromSelections();
    alert("Please select one or more active products first.");
    return;
  }

  selectedContacts = new Set(
    getEligibleContactsForProducts([...selectedProducts])
      .map(c => String(c.id))
  );

  rebuildBatchFromSelections();
};

$("clearContacts").onclick = () => {
  selectedContacts = new Set();
  rebuildBatchFromSelections();
};

$("allProducts").onclick = () => {
  selectedProducts = new Set(
    state.products
      .filter(p => p.dealStatus !== "closed")
      .map(p => String(p.id))
  );

  rebuildBatchFromSelections();
};

$("clearProducts").onclick = () => {
  selectedProducts = new Set();
  selectedContacts = new Set();
  rebuildBatchFromSelections();
};

$("sendContactSearch").oninput = renderSendLists;
$("sendProductSearch").oninput = renderSendLists;
$("sendBrandFilter").onchange = () => {
  selectedProducts = new Set();
  selectedContacts = new Set();
  rebuildBatchFromSelections();
};
$("clearSendBrand").onclick = () => {
  $("sendBrandFilter").value = "";
  selectedProducts = new Set();
  selectedContacts = new Set();
  rebuildBatchFromSelections();
};

function updateBatchUI() {
  const valid = batch.filter(x => x.contactId && x.productId);

  $("batchInfo").textContent = valid.length
    ? `Ready: ${valid.length} contact-product share(s). ${Math.max(0, valid.length - batchIndex)} remaining.`
    : "Select at least one contact and one product.";

  $("openNext").disabled = !valid.length || batchIndex >= valid.length;

  const cur = valid[batchIndex];

  if (cur) {
    const c = state.contacts.find(
      x => String(x.id) === String(cur.contactId)
    );

    const p = state.products.find(
      x => String(x.id) === String(cur.productId)
    );

    $("message").value = c && p ? makeMessage(c, p) : "";

    if (p) {
      const t = productTotals(p.id);

      $("batchInfo").textContent +=
        ` Stock: ${formatQuantity(t.available)} ${t.unit} available for ${p.name}.`;
    }
  } else if (!valid.length) {
    $("message").value = "";
  }

  $("openNext").textContent = valid.length && batchIndex < valid.length
    ? `Open Next WhatsApp (${valid.length - batchIndex} left)`
    : "Batch Completed";
}

function makeMessage(c, p) {
  const variants = Array.isArray(p.links) && p.links.length
    ? p.links
    : [{ productType: p.productType || "", description: p.description || "", price: p.price || "", link: p.link || "" }];
  const linkList = variants.map((v, i) => {
    const title = `${p.brand || p.name || "Brand"} - ${v.productType || p.productType || "Product"}`;
    const details = [v.description || ""].filter(Boolean);
    return `${i + 1}. ${title}${details.length ? `\n   ${details.join(" | ")}` : ""}\n   🔗 ${v.link || ""}`;
  }).join("\n\n");
  return `🥳 Something FREE is waiting for you! 🎁

Hi ${c.name} 👋

👇 Available options:
${linkList}

🛒 Place your order and enjoy your deal! 😍

💥 Deal Dhamaka — Happy Shopping! 🎉`;
}

$("openNext").onclick = () => {
  const valid = batch.filter(x => x.contactId && x.productId);
  const item = valid[batchIndex];

  if (!item) return;

  const c = state.contacts.find(
    x => String(x.id) === String(item.contactId)
  );

  const p = state.products.find(
    x => String(x.id) === String(item.productId)
  );

  if (!c || !p) {
    return alert("Please refresh your selection.");
  }

  const phone = c.phone.replace(/\D/g, "");

  if (phone.length < 10) {
    return alert("Please use a valid WhatsApp number including country code.");
  }

  const stock = productTotals(p.id);

  if (stock.available < 1) {
    alert(
      `No available stock for "${p.name}".\n` +
      `Allotted: ${stock.allotted} ${stock.unit}\n` +
      `Already shared: ${stock.shared}\n\n` +
      "This share was not recorded. Increase the allotment or choose another product."
    );

    batchIndex++;
    updateBatchUI();
    return;
  }

  const msg = $("message").value.trim() || makeMessage(c, p);

  state.shares.push({
    id: uid(),
    contactId: c.id,
    contactName: c.name,
    phone,
    productId: p.id,
    productName: p.name,
    brand: p.brand,
    productType: p.productType,
    platform: p.platform,
    priceSnapshot: productLinkTotal(p),
    time: Date.now(),
    message: msg,
    status: "WhatsApp opened; send not confirmed",
    ordered: false,
    orderedAt: ""
  });

  if (isReshareAllowed(c.id, p.id)) setReshareAllowed(c.id, p.id, false);

  save();

  batchIndex++;
  updateBatchUI();
  renderTracking();
  renderHistory();

  window.location.href =
    `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
};

$("resetBatch").onclick = () => {
  selectedContacts = new Set();
  selectedProducts = new Set();
  batch = [];
  batchIndex = 0;
  renderSendLists();
};

/* =========================
   SHARE HISTORY
========================= */

function renderHistory() {
  const query = ($("historySearch")?.value || "").trim().toLowerCase();

  const records = [...state.shares]
    .filter(x => {
      const searchable = [
        x.contactName, x.phone, x.productName, x.brand,
        x.productType, x.status
      ].join(" ").toLowerCase();
      return searchable.includes(query);
    })
    .sort((a, b) => Number(b.time || 0) - Number(a.time || 0));

  $("historyList").innerHTML = records.length
    ? records.map(x => `
      <div class="item">
        <div>
          <h3>${esc(x.contactName)} · ${esc(x.productName)}</h3>
          <p>${esc(x.brand)} · ${esc(x.productType)}</p>
          <p>${x.time ? new Date(x.time).toLocaleString() : ""}</p>
          <p>${esc(x.phone)} · ${esc(x.status || "Share initiated")}</p>
          <p><b>Product Ordered:</b> ${x.ordered ? "Yes" : "No"}</p>
        </div>

        <button
          onclick="deleteShare('${esc(x.id)}')"
          class="delete-history"
        >🗑️ Delete</button>
      </div>
    `).join("")
    : `<div class="empty">${query ? "No history matches your search." : "No share attempts recorded yet."}</div>`;
}

$("clearHistory").onclick = () => {
  if (confirm("Clear all share history and tracking records?")) {
    (state.shares || []).forEach(share => recordShareDeletion(share.id));
    state.shares = [];
    save();
    renderHistory();
    renderTracking();
    if (typeof window.renderRecipientsTab === "function") window.renderRecipientsTab();
  }
};

function countBy(items, keyFn) {
  const m = new Map();

  items.forEach(x => {
    const k = keyFn(x) || "Unspecified";
    m.set(k, (m.get(k) || 0) + 1);
  });

  return [...m.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0])
  );
}

function reportRows(el, entries) {
  $(el).innerHTML = entries.length
    ? entries.map(([k, v]) => `
        <div class="report-row">
          <span>${esc(k)}</span>
          <strong>${v}</strong>
        </div>
      `).join("")
    : '<div class="report-empty">No records for this selection.</div>';
}

function recordShareDeletion(shareId) {
  if (!Array.isArray(state.activity)) state.activity = [];
  const id = String(shareId);
  if (state.activity.some(a => a && a.type === "dd_share_deleted" && String(a.shareId) === id)) return;
  state.activity.push({
    id: "share-delete-" + id,
    type: "dd_share_deleted",
    shareId: id,
    deletedAt: new Date().toISOString(),
    time: Date.now()
  });
}

function deleteShare(shareId) {
  if (!confirm("Delete this history record and its tracking record?")) {
    return;
  }

  recordShareDeletion(shareId);
  state.shares = state.shares.filter(
    x => String(x.id) !== String(shareId)
  );

  save();
  renderHistory();
  renderTracking();
  if (typeof window.renderRecipientsTab === "function") window.renderRecipientsTab();
}

/* =========================
   ORDER STATUS
========================= */

function toggleOrdered(shareId, checked) {
  const item = state.shares.find(
    x => String(x.id) === String(shareId)
  );

  if (!item) return;

  item.ordered = checked;
  item.orderedAt = checked
    ? (item.orderedAt || new Date().toISOString())
    : "";

  save();
  renderTracking();
  renderHistory();
}

/* =========================
   BRAND / PRODUCT TYPE STATUS TABLES
========================= */

function renderStatusTable(
  elementId,
  dimension,
  filteredShares,
  selectedBrands,
  selectedTypes
) {
  const groups = new Map();

  // Aggregate allotment from products, respecting brand/type filters.
  state.products.forEach(product => {
    const brand = String(
      product.brand || product.name || "Unspecified"
    ).trim() || "Unspecified";

    const type = String(
      product.productType || "Unspecified"
    ).trim() || "Unspecified";

    if (selectedBrands.length && !selectedBrands.includes(brand)) return;
    if (selectedTypes.length && !selectedTypes.includes(type)) return;

    const label = dimension === "brand" ? brand : type;

    if (!groups.has(label)) {
      groups.set(label, {
        allotted: 0,
        shared: 0,
        ordered: 0
      });
    }

    groups.get(label).allotted += quantity(product.allottedQty);
  });

  // Aggregate share and order counts using active share filters.
  filteredShares.forEach(share => {
    const label = String(
      dimension === "brand"
        ? (share.brand || share.productName || "Unspecified")
        : (share.productType || "Unspecified")
    ).trim() || "Unspecified";

    if (!groups.has(label)) {
      groups.set(label, {
        allotted: 0,
        shared: 0,
        ordered: 0
      });
    }

    const row = groups.get(label);
    row.shared += 1;

    if (share.ordered) {
      row.ordered += 1;
    }
  });

  const rows = [...groups.entries()]
    .map(([label, values]) => ({
      label,
      ...values,
      pendingAllotted: Math.max(
        0,
        values.allotted - values.shared
      ),
      pendingOrdered: Math.max(
        0,
        values.shared - values.ordered
      ),
      overAllocated: Math.max(
        0,
        values.shared - values.allotted
      )
    }))
    .sort((a, b) =>
      b.shared - a.shared ||
      a.label.localeCompare(b.label)
    );

  const totals = rows.reduce((sum, row) => {
    sum.allotted += row.allotted;
    sum.shared += row.shared;
    sum.ordered += row.ordered;
    sum.pendingAllotted += row.pendingAllotted;
    sum.pendingOrdered += row.pendingOrdered;
    sum.overAllocated += row.overAllocated;

    return sum;
  }, {
    allotted: 0,
    shared: 0,
    ordered: 0,
    pendingAllotted: 0,
    pendingOrdered: 0,
    overAllocated: 0
  });

  const fmt = formatQuantity;
  const table = $(elementId);

  if (!table) return;

  const dimensionLabel = dimension === "brand"
    ? "Brand"
    : "Product Type";

  table.innerHTML = `
    <div class="status-table-wrap">
      <table class="status-table">
        <thead>
          <tr>
            <th>${dimensionLabel}</th>
            <th>Allotted</th>
            <th>Shared</th>
            <th>Ordered</th>
            <th>Pending Allotted</th>
            <th>Pending Ordered</th>
          </tr>
        </thead>

        <tbody>
          ${rows.length
            ? rows.map(row => `
              <tr>
                <td>
                  ${esc(row.label)}
                  ${row.overAllocated
                    ? `<small class="over-allocation">Over-allocated by ${fmt(row.overAllocated)}</small>`
                    : ""}
                </td>
                <td>${fmt(row.allotted)}</td>
                <td>${fmt(row.shared)}</td>
                <td>${fmt(row.ordered)}</td>
                <td>${fmt(row.pendingAllotted)}</td>
                <td>${fmt(row.pendingOrdered)}</td>
              </tr>
            `).join("")
            : `
              <tr>
                <td colspan="6">No records available.</td>
              </tr>
            `
          }
        </tbody>

        <tfoot>
          <tr>
            <td>TOTAL</td>
            <td>${fmt(totals.allotted)}</td>
            <td>${fmt(totals.shared)}</td>
            <td>${fmt(totals.ordered)}</td>
            <td>${fmt(totals.pendingAllotted)}</td>
            <td>${fmt(totals.pendingOrdered)}</td>
          </tr>
        </tfoot>
      </table>
    </div>

    <p class="hint">
      Shared = saved share records.
      Pending Allotted = Allotted − Shared.
      Pending Ordered = Shared − Ordered.
      Over-allocation is shown separately where applicable.
    </p>
  `;
}

/* =========================
   TRACKING DASHBOARD
========================= */

const trackingFilterSearch = {
  filterBrand: "",
  filterType: "",
  filterRecipient: ""
};

function renderTracking() {
  const manualHost = $("manualShareHost");
  if (manualHost && !$("manualSharePanel")) {
    const panel = document.createElement("section");
    panel.id = "manualSharePanel";
    panel.className = "card";
    panel.innerHTML = `
      <h3>Manual Share / Order Entry</h3>
      <p class="hint">Select multiple contacts and products. Each selected contact-product combination will be recorded separately and included in reports.</p>
      <div class="manual-multi-head">
        <strong>Contacts</strong>
        <span id="manualContactCount" class="hint">0 selected</span>
      </div>
      <input id="manualContactSearch" type="search" placeholder="Search contacts..." aria-label="Search contacts">
      <div class="manual-multi-actions">
        <button type="button" class="secondary" id="manualContactsAll">Select all</button>
        <button type="button" class="secondary" id="manualContactsClear">Clear</button>
      </div>
      <div id="manualContactOptions" class="manual-multi-options" aria-label="Select multiple contacts"></div>

      <div class="manual-multi-head">
        <strong>Products</strong>
        <span id="manualProductCount" class="hint">0 selected</span>
      </div>
      <input id="manualProductSearch" type="search" placeholder="Search products..." aria-label="Search products">
      <div class="manual-multi-actions">
        <button type="button" class="secondary" id="manualProductsAll">Select all</button>
        <button type="button" class="secondary" id="manualProductsClear">Clear</button>
      </div>
      <div id="manualProductOptions" class="manual-multi-options" aria-label="Select multiple products"></div>
      <label class="checkrow"><input type="checkbox" id="manualShareOrdered"><span>Already ordered / received</span></label>
      <p class="hint" id="manualCombinationCount">0 share records will be created.</p>
      <button type="button" class="primary big" id="manualShareSave">Save manual records</button>
    `;
    manualHost.appendChild(panel);
  }

  const contactBox = $("manualContactOptions"), productBox = $("manualProductOptions");
  if (contactBox && productBox) {
    const selectedContacts = new Set(
      [...contactBox.querySelectorAll('input:checked')].map(x => x.value)
    );
    const selectedProducts = new Set(
      [...productBox.querySelectorAll('input:checked')].map(x => x.value)
    );
    const renderChoices = (box, items, selected, kind, query) => {
      const q = String(query || "").trim().toLowerCase();
      const visible = items.filter(item => {
        const hay = kind === "contact"
          ? `${item.name || ""} ${item.phone || ""}`
          : `${item.brand || ""} ${item.name || ""} ${item.productType || ""}`;
        return hay.toLowerCase().includes(q);
      });
      box.innerHTML = visible.length ? visible.map(item => {
        const id = String(item.id);
        const label = kind === "contact"
          ? `${item.name || "Unnamed"} · ${item.phone || ""}`
          : `${item.brand || item.name || "Product"} · ${item.name || ""}`;
        return `<label class="manual-multi-option"><input type="checkbox" value="${esc(id)}" ${selected.has(id) ? "checked" : ""}><span>${esc(label)}</span></label>`;
      }).join("") : '<p class="hint">No matching records.</p>';
    };
    renderChoices(contactBox, state.contacts, selectedContacts, "contact", $("manualContactSearch")?.value);
    renderChoices(productBox, state.products, selectedProducts, "product", $("manualProductSearch")?.value);

    const refreshManualCounts = () => {
      const c = contactBox.querySelectorAll('input:checked').length;
      const pr = productBox.querySelectorAll('input:checked').length;
      $("manualContactCount").textContent = `${c} selected`;
      $("manualProductCount").textContent = `${pr} selected`;
      $("manualCombinationCount").textContent = `${c * pr} share record(s) will be created (${c} contacts × ${pr} products).`;
      $("manualShareSave").disabled = !c || !pr;
    };
    const rerenderPreserving = () => {
      const c = new Set([...contactBox.querySelectorAll('input:checked')].map(x=>x.value));
      const pr = new Set([...productBox.querySelectorAll('input:checked')].map(x=>x.value));
      renderChoices(contactBox,state.contacts,c,"contact",$("manualContactSearch").value);
      renderChoices(productBox,state.products,pr,"product",$("manualProductSearch").value);
      refreshManualCounts();
    };
    contactBox.onchange = rerenderPreserving;
    productBox.onchange = rerenderPreserving;
    $("manualContactSearch").oninput = rerenderPreserving;
    $("manualProductSearch").oninput = rerenderPreserving;
    $("manualContactsAll").onclick = () => {
      const c = new Set([...contactBox.querySelectorAll('input')].map(x=>x.value));
      state.contacts.forEach(x=>c.add(String(x.id)));
      renderChoices(contactBox,state.contacts,c,"contact",$("manualContactSearch").value); refreshManualCounts();
    };
    $("manualContactsClear").onclick = () => { renderChoices(contactBox,state.contacts,new Set(),"contact",$("manualContactSearch").value); refreshManualCounts(); };
    $("manualProductsAll").onclick = () => {
      const v = new Set([...productBox.querySelectorAll('input')].map(x=>x.value));
      state.products.forEach(x=>v.add(String(x.id)));
      renderChoices(productBox,state.products,v,"product",$("manualProductSearch").value); refreshManualCounts();
    };
    $("manualProductsClear").onclick = () => { renderChoices(productBox,state.products,new Set(),"product",$("manualProductSearch").value); refreshManualCounts(); };

    $("manualShareSave").onclick = () => {
      const contactIds = [...contactBox.querySelectorAll('input:checked')].map(x=>x.value);
      const productIds = [...productBox.querySelectorAll('input:checked')].map(x=>x.value);
      if (!contactIds.length || !productIds.length) return alert("Select at least one contact and one product.");
      const ordered = $("manualShareOrdered").checked;
      const now = Date.now();
      let created = 0;
      contactIds.forEach(contactId => {
        const contact = state.contacts.find(c=>String(c.id)===contactId);
        if (!contact) return;
        productIds.forEach(productId => {
          const product = state.products.find(p=>String(p.id)===productId);
          if (!product) return;
          state.shares.push({
            id:uid(),contactId:contact.id,contactName:contact.name,
            phone:String(contact.phone || "").replace(/\D/g,""),
            productId:product.id,productName:product.name,brand:product.brand,
            productType:product.productType,platform:product.platform,
            priceSnapshot:productLinkTotal(product),time:now,
            message:"Manually recorded in Deal Dhamaka Agent V2",
            status:"Manually marked as shared",ordered,
            orderedAt:ordered?new Date(now).toISOString():""
          });
          created++;
        });
      });
      if (!created) return alert("No records were created. Please check your selections.");
      save();
      alert(`${created} manual share record(s) saved${ordered ? " and marked ordered/received" : ""}.`);
      $("manualShareOrdered").checked = false;
      $("manualContactSearch").value = ""; $("manualProductSearch").value = "";
      renderTracking(); renderHistory(); renderSendLists();
    };
    refreshManualCounts();
  }
  // Reports use current product metadata. Deleted products are excluded from
  // live tracking and inventory reports; historical entries remain in History.
  const reportShares = state.shares.map(record => {
    const product = record.productId == null
      ? state.products.find(p =>
          String(p.name || p.brand || "").trim() ===
            String(record.productName || record.brand || "").trim() &&
          String(p.productType || "").trim() ===
            String(record.productType || "").trim()
        )
      : state.products.find(p => String(p.id) === String(record.productId));

    if (record.productId != null && !product) return null;
    return product ? {
      ...record,
      brand: product.brand || product.name || "",
      productType: product.productType || "",
      productName: product.name || product.brand || ""
    } : record;
  }).filter(Boolean);

  const brands = [...new Set(
    reportShares.map(x => x.brand).filter(Boolean)
  )].sort();

  const types = [...new Set(
    reportShares.map(x => x.productType).filter(Boolean)
  )].sort();

  const recipients = [...new Set(
    reportShares.map(x => x.contactName).filter(Boolean)
  )].sort();

  const getSelectedValues = id => {
    const container = $(id);
    if (!container) return [];

    return [...container.querySelectorAll(
      'input[type="checkbox"]:checked'
    )].map(input => input.value);
  };

  const setOptions = (id, values, selectedValues) => {
    const container = $(id);
    if (!container) return;

    const searchText = trackingFilterSearch[id] || "";
    const label = id === "filterBrand"
      ? "brands"
      : id === "filterType"
        ? "product types"
        : "recipients";

    if (!values.length) {
      container.innerHTML =
        '<p class="hint">No options available.</p>';
      return;
    }

    container.innerHTML = `
      <input
        type="search"
        class="tracking-filter-search"
        data-filter-search="${id}"
        placeholder="Search ${label}..."
        aria-label="Search ${label}"
        value="${esc(searchText)}"
        autocomplete="off"
      >

      <div class="tracking-filter-options">
        ${values.map(value => `
          <label
            class="filter-option"
            data-filter-label="${esc(value.toLowerCase())}"
          >
            <input
              type="checkbox"
              value="${esc(value)}"
              ${selectedValues.includes(value) ? "checked" : ""}
            >
            <span>${esc(value)}</span>
          </label>
        `).join("")}
      </div>

      <p class="tracking-filter-no-results" hidden>
        No matching options.
      </p>
    `;

    const searchInput = container.querySelector(
      "[data-filter-search]"
    );

    const options = [
      ...container.querySelectorAll(".filter-option")
    ];

    const noResults = container.querySelector(
      ".tracking-filter-no-results"
    );

    const applySearch = () => {
      const query = searchInput.value.trim().toLowerCase();
      trackingFilterSearch[id] = searchInput.value;

      let visibleCount = 0;

      options.forEach(option => {
        const matches =
          option.dataset.filterLabel.includes(query);

        option.hidden = !matches;

        if (matches) visibleCount++;
      });

      noResults.hidden = visibleCount > 0;
    };

    searchInput.addEventListener("input", applySearch);
    applySearch();
  };

  const oldBrands = getSelectedValues("filterBrand");
  const oldTypes = getSelectedValues("filterType");
  const oldRecipients = getSelectedValues("filterRecipient");

  setOptions("filterBrand", brands, oldBrands);
  setOptions("filterType", types, oldTypes);
  setOptions("filterRecipient", recipients, oldRecipients);

  const updateSummary = (id, values, allLabel) => {
    $(id).textContent = !values.length
      ? allLabel
      : values.length === 1
        ? values[0]
        : values.length + " selected";
  };

  updateSummary(
    "brandFilterSummary",
    oldBrands,
    "All Brands"
  );

  updateSummary(
    "typeFilterSummary",
    oldTypes,
    "All Product Types"
  );

  updateSummary(
    "recipientFilterSummary",
    oldRecipients,
    "All Recipients"
  );

  $("trackTotal").textContent = reportShares.length;
  $("trackBrands").textContent = brands.length;
  $("trackTypes").textContent = types.length;
  $("trackRecipients").textContent = recipients.length;

  const selectedBrands = getSelectedValues("filterBrand");
  const selectedTypes = getSelectedValues("filterType");
  const selectedRecipients = getSelectedValues("filterRecipient");

  const from = $("filterFrom").value
    ? new Date(
        $("filterFrom").value + "T00:00:00"
      ).getTime()
    : 0;

  const to = $("filterTo").value
    ? new Date(
        $("filterTo").value + "T23:59:59.999"
      ).getTime()
    : Infinity;

  const orderStatus = $("filterOrderStatus").value;

  const a = reportShares.filter(x =>
    (!selectedBrands.length ||
      selectedBrands.includes(x.brand)) &&
    (!selectedTypes.length ||
      selectedTypes.includes(x.productType)) &&
    (!selectedRecipients.length ||
      selectedRecipients.includes(x.contactName)) &&
    Number(x.time || 0) >= from &&
    Number(x.time || 0) <= to &&
    (
      orderStatus === "all" ||
      (orderStatus === "ordered" && !!x.ordered) ||
      (orderStatus === "pending" && !x.ordered)
    )
  );

  renderStatusTable(
    "brandCounts",
    "brand",
    a,
    selectedBrands,
    selectedTypes
  );

  renderStatusTable(
    "typeCounts",
    "type",
    a,
    selectedBrands,
    selectedTypes
  );

  reportRows(
    "comboCounts",
    countBy(a, x =>
      (x.brand || "Unspecified") + " + " +
      (x.productType || "Unspecified")
    )
  );

  reportRows(
    "recipientCounts",
    countBy(a, x => x.contactName)
  );

  // Add the total AFTER reportRows renders the recipient list.
  const recipientTotal = $("recipientCounts");

  if (recipientTotal) {
    const totalRow = document.createElement("div");
    totalRow.className = "recipient-count-total";

    const totalLabel = document.createElement("span");
    totalLabel.textContent = "Total Shares";

    const totalValue = document.createElement("strong");
    totalValue.textContent = String(a.length);

    totalRow.append(totalLabel, totalValue);
    recipientTotal.appendChild(totalRow);
  }

  const ordered = a.filter(x => x.ordered).length;
  const pending = a.length - ordered;

  $("trackingDetails").innerHTML = `
    <div class="card order-summary">
      <p>
        <b>Share attempts / allocated units:</b>
        ${a.length}
      </p>
      <p>
        <b>Contacts marked ordered:</b> ${ordered}
      </p>
      <p>
        <b>Not marked ordered:</b> ${pending}
      </p>
    </div>
  ` + (a.length
    ? [...a]
      .sort(
        (x, y) => Number(y.time || 0) - Number(x.time || 0)
      )
      .map(x => `
        <div class="detail-card">
          <h4>
            ${esc(x.contactName)} ←
            ${esc(x.brand || x.productName)}
          </h4>

          <p>
            <span class="badge">
              ${esc(x.brand || "No brand")}
            </span>
            <span class="badge">
              ${esc(x.productType || "No type")}
            </span>
          </p>

          <p>
            ${x.time ? new Date(x.time).toLocaleString() : ""}
            · ${esc(x.phone)}
          </p>

          <p>
            ${esc(
              x.status ||
              "Share initiated; delivery not confirmed"
            )}
          </p>

          <label class="ordered-toggle">
            <input
              type="checkbox"
              ${x.ordered ? "checked" : ""}
              onchange="toggleOrdered(
                '${esc(x.id)}',
                this.checked
              )"
            >
            Product Ordered
          </label>
        </div>
      `).join("")
    : '<div class="report-empty">No records match these filters.</div>');
}

["filterBrand", "filterType", "filterRecipient"].forEach(id => {
  $(id).addEventListener("change", renderTracking);
});

["filterFrom", "filterTo", "filterOrderStatus"].forEach(id => {
  $(id).addEventListener("change", renderTracking);
});

$("refreshTracking").onclick = renderTracking;

$("clearFilters").onclick = () => {
  ["filterBrand", "filterType", "filterRecipient"].forEach(id => {
    $(id)
      .querySelectorAll('input[type="checkbox"]')
      .forEach(input => {
        input.checked = false;
      });

    trackingFilterSearch[id] = "";
  });

  $("filterFrom").value = "";
  $("filterTo").value = "";
  $("filterOrderStatus").value = "all";

  renderTracking();
};


/* =========================
   CSV AND BACKUP EXPORT
========================= */

function download(name, content, type) {
  const a = document.createElement("a");
  const url = URL.createObjectURL(
    new Blob([content], { type })
  );

  a.href = url;
  a.download = name;
  a.click();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$("exportTrackingCsv").onclick = () => {
  const headers = [
    "Date",
    "Recipient",
    "Phone",
    "Product",
    "Brand",
    "Product Type",
    "Platform",
    "Status",
    "Product Ordered",
    "Allocated Unit"
  ];

  const rows = state.shares.map(x => [
    x.time ? new Date(x.time).toISOString() : "",
    x.contactName,
    x.phone,
    x.productName,
    x.brand,
    x.productType,
    x.platform,
    x.status,
    !!x.ordered,
    "1"
  ]);

  const csv = [headers, ...rows]
    .map(r =>
      r.map(v => '"' + String(v ?? "").replace(/"/g, '""') + '"')
        .join(",")
    )
    .join("\r\n");

  download(
    "deal-dhamaka-tracking.csv",
    csv,
    "text/csv;charset=utf-8"
  );
};

$("exportData").onclick = () => {
  const cleanState = {
    contacts: state.contacts,
    products: state.products,
    shares: state.shares.map(s => {
      const record = { ...s };
      delete record.fulfilled;
      delete record.fulfilledAt;
      return record;
    }),
    activity: Array.isArray(state.activity) ? state.activity : [],
    templates: Array.isArray(state.templates) ? state.templates : []
  };

  download(
    "deal-dhamaka-backup.json",
    JSON.stringify({
      version: 2,
      exportedAt: new Date().toISOString(),
      ...cleanState
    }, null, 2),
    "application/json"
  );
};

$("importData").onchange = async e => {
  try {
    const f = e.target.files[0];
    if (!f) return;

    const d = JSON.parse(await f.text());

    if (!confirm(
      "Import backup? Existing contacts/products/shares will be merged; matching IDs will be replaced."
    )) return;

    for (const k of ["contacts", "products", "shares", "activity", "templates"]) {
      if (Array.isArray(d[k])) {
        const map = new Map(state[k].map(x => [x.id, x]));

        d[k].forEach(x => map.set(x.id || uid(), x));
        state[k] = [...map.values()];
      }
    }

    state.products = state.products.map(p => ({
      ...p,
      allottedQty: quantity(p.allottedQty),
      quantityUnit: p.quantityUnit || "units"
    }));

    state.shares = state.shares.map(s => {
      const record = { ...s };
      delete record.fulfilled;
      delete record.fulfilledAt;

      return {
        ...record,
        ordered: !!record.ordered,
        orderedAt: record.orderedAt || ""
      };
    });

    save();
    alert("Backup imported.");
    showPage("dashboard");
  } catch (err) {
    alert("Could not import this backup. Please check the JSON file.");
  } finally {
    e.target.value = "";
  }
};

/* =========================
   CSV IMPORT
========================= */

function parseCSV(text) {
  const rows = [];
  let row = [], cell = "", q = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i], n = text[i + 1];

    if (ch === '"' && q && n === '"') {
      cell += '"';
      i++;
      continue;
    }

    if (ch === '"') {
      q = !q;
      continue;
    }

    if (ch === "," && !q) {
      row.push(cell);
      cell = "";
      continue;
    }

    if ((ch === "\n" || ch === "\r") && !q) {
      if (ch === "\r" && n === "\n") i++;

      row.push(cell);

      if (row.some(x => x.trim())) rows.push(row);

      row = [];
      cell = "";
      continue;
    }

    cell += ch;
  }

  row.push(cell);

  if (row.some(x => x.trim())) rows.push(row);

  return rows;
}

async function importCSV(file, type) {
  if (!file) return;

  try {
    const rows = parseCSV(await file.text());

    if (rows.length < 2) {
      throw new Error("No data rows");
    }

    const h = rows.shift().map(x => x.trim().toLowerCase());
    let added = 0;

    for (const r of rows) {
      const o = {};

      h.forEach((k, i) => {
        o[k] = (r[i] || "").trim();
      });

      if (type === "contacts") {
        const name = o.name || o["full name"];
        const phone = o.phone || o["whatsapp number"] || o.number;

        if (name && phone) {
          state.contacts.push({
            id: uid(),
            name,
            phone: phone.replace(/\D/g, ""),
            category: o.category || "General"
          });

          added++;
        }
      } else {
        const name = o.name || o["product name"];
        const link = o.link || o["product link"] || o.url;

        if (name && link) {
          state.products.push({
            id: uid(),
            name,
            brand: o.brand || o["brand name"] || "",
            productType:
              o["product type"] || o.producttype || o.type || "",
            description: o.description || "",
            price: o.price || "",
            platform: o.platform || "Other",
            link,
            allottedQty: quantity(
              o["allotted quantity"] || o.allottedqty || 0
            ),
            quantityUnit:
              o["quantity unit"] || o.quantityunit || "units",
            dealStartDate: o["deal start date"] || o.dealstartdate || new Date().toISOString().slice(0,10),
            dealEndDate: o["deal end date"] || o.dealenddate || ""
          });

          const imported = state.products.pop();
          state.products.unshift(imported);
          added++;
        }
      }
    }

    save();
    alert(`Import complete: ${added} ${type} added.`);
    showPage(type);
  } catch (err) {
    alert("CSV import failed. Check the header row and file format.");
  } finally {
    if (type === "contacts") $("contactsCsv").value = "";
    else $("productsCsv").value = "";
  }
}

$("importCsvContacts").onclick = () => $("contactsCsv").click();
$("contactsCsv").onchange = e =>
  importCSV(e.target.files[0], "contacts");

$("importCsvProducts").onclick = () => $("productsCsv").click();
$("productsCsv").onchange = e =>
  importCSV(e.target.files[0], "products");

/* =========================
   DATA RESET
========================= */

$("resetData").onclick = () => {
  if (confirm(
    "Delete all contacts, products and share history from this browser? This cannot be undone."
  )) {
    state = {
      contacts: [],
      products: [],
      shares: [],
      activity: [],
      templates: []
    };

    save();

    batch = [];
    batchIndex = 0;
    selectedContacts.clear();
    selectedProducts.clear();

    showPage("dashboard");
  }
};

/* =========================
   APP INSTALLATION
========================= */

let deferred;

window.addEventListener("beforeinstallprompt", e => {
  e.preventDefault();
  deferred = e;
  $("installBtn").hidden = false;
});

$("installBtn").onclick = async () => {
  if (deferred) {
    await deferred.prompt();
    deferred = null;
    $("installBtn").hidden = true;
  }
};


function exportAllContactsExcel(){
  const KEY="dealDhamakaAgentV2";let store={};
  try{store=JSON.parse(localStorage.getItem(KEY)||"{}")||{};}catch(e){}
  const contacts=Array.isArray(store.contacts)?store.contacts:[];
  if(!contacts.length){alert("No contacts available to export.");return;}
  const preferred=["name","phone","upiId","category","amazonProfileUrl","amazonProfile"];
  const keys=[...new Set(contacts.flatMap(c=>Object.keys(c||{})))];
  const ordered=[...preferred.filter(k=>keys.includes(k)),...keys.filter(k=>!preferred.includes(k)).sort()];
  const labels={name:"Contact Name",phone:"WhatsApp Number",upiId:"UPI ID",category:"Category",amazonProfileUrl:"Amazon Profile Link",amazonProfile:"Amazon Profile"};
  const matrix=[[...ordered.map(k=>labels[k]||k)],...contacts.map(c=>ordered.map(k=>{const v=c?.[k];return v==null?"":typeof v==="object"?JSON.stringify(v):v;}))];
  if(window.XLSX){
    const wb=XLSX.utils.book_new(),ws=XLSX.utils.aoa_to_sheet(matrix);
    ws["!cols"]=ordered.map(k=>({wch:Math.min(42,Math.max(16,(labels[k]||k).length+4))}));
    XLSX.utils.book_append_sheet(wb,ws,"Contacts");XLSX.writeFile(wb,"Deals-by-TA-Contacts.xlsx");
  }else{
    const csv=matrix.map(r=>r.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"})),a=document.createElement("a");
    a.href=url;a.download="Deals-by-TA-Contacts.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
}
document.addEventListener("DOMContentLoaded",()=>{const b=document.getElementById("exportContactsExcel");if(b)b.addEventListener("click",exportAllContactsExcel);});

/* =========================
   INITIALIZATION
========================= */

load();
save();
renderSendLists();

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () =>
    navigator.serviceWorker.register("./sw.js").catch(() => {})
  );
}


/* Refresh the in-memory app state and the currently visible page after cloud pulls.
   Cloud writes update localStorage in this tab; the browser's native storage event
   does not fire in the same tab, so this explicit event keeps screens current. */
window.addEventListener("deal-dhamaka-data-updated", () => {
  const activePage = document.querySelector(".page.active")?.id || "dashboard";
  load();
  if (activePage === "contacts") renderContacts();
  else if (activePage === "products") renderProducts();
  else if (activePage === "send") renderSendLists();
  else if (activePage === "history") renderHistory();
  else if (activePage === "tracking") renderTracking();
  else if (activePage === "refunds" && typeof window.renderRefunds === "function") window.renderRefunds();
  updateStats();
  if (typeof window.renderPayments === "function") window.renderPayments();
});
