// popup.js - rendu panier et export Excel avec dimensions

// --- Helpers storage
function storageGet(key) { return new Promise(res => chrome.storage.local.get(key, items => res(items[key]))); }
function storageSet(obj) { return new Promise(res => chrome.storage.local.set(obj, () => res())); }

// --- GET_CART depuis service worker
function getCartFromSW() {
  return new Promise(resolve => {
    try {
      chrome.runtime.sendMessage({ type: 'GET_CART' }, resp => {
        if (chrome.runtime.lastError) { resolve(null); return; }
        resolve(resp?.cart || []);
      });
    } catch { resolve(null); }
  });
}

// --- Rendu tableau produits
async function renderCartArray(itemsContainer, cart) {
  itemsContainer.innerHTML = '';
  if (!cart?.length) {
    itemsContainer.innerHTML = '<p style="text-align:center;color:#666;margin:8px 0;">Panier vide.</p>';
    return;
  }

  cart.forEach((p, i) => {
    const root = document.createElement('div');
    root.className = 'item';
    root.style.display = 'flex';
    root.style.gap = '10px';
    root.style.alignItems = 'center';
    root.style.marginBottom = '6px';

    const img = document.createElement('img');
    img.src = p.images?.[0] || 'icons/icon128.png';
    img.alt = p.title || 'Produit';
    img.style.width = '50px';
    img.style.height = '50px';
    img.style.objectFit = 'cover';
    img.style.borderRadius = '6px';
    img.style.flexShrink = 0;

    const info = document.createElement('div');
    info.style.flex = '1';
    info.style.minWidth = '0';
    info.style.display = 'flex';
    info.style.flexDirection = 'column';
    info.style.gap = '2px';

    const title = document.createElement('div');
    title.style.fontWeight = '600';
    title.style.fontSize = '14px';
    title.style.overflow = 'hidden';
    title.style.textOverflow = 'ellipsis';
    title.style.whiteSpace = 'nowrap';
    title.textContent = p.title || 'Sans titre';

    const meta = document.createElement('div');
    meta.style.fontSize = '12px';
    meta.style.color = '#666';
    meta.textContent = `${p.price || ''} ${p.currency || ''}`;

    info.appendChild(title);
    info.appendChild(meta);

    if (p.dimensions) {
      const dims = document.createElement('div');
      dims.style.fontSize = '11px';
      dims.style.color = '#999';
      dims.textContent = `Dimensions: ${p.dimensions}`;
      info.appendChild(dims);
    }

    const qty = document.createElement('input');
    qty.type = 'number';
    qty.value = p.quantity || 1;
    qty.style.width = '60px';
    qty.style.padding = '4px 6px';
    qty.style.borderRadius = '6px';
    qty.style.border = '1px solid #ccc';
    qty.addEventListener('change', async e => {
      const newQty = Math.max(1, parseInt(e.target.value) || 1);
      const cartNow = await storageGet('cart') || [];
      if (!cartNow[i]) return;
      cartNow[i].quantity = newQty;
      await storageSet({ cart: cartNow });
      renderCartArray(itemsContainer, cartNow); // mise à jour immédiate
    });

    const del = document.createElement('button');
    del.textContent = 'Suppr';
    del.style.cursor = 'pointer';
    del.style.padding = '4px 6px';
    del.style.border = 'none';
    del.style.background = 'transparent';
    del.style.color = '#c33';
    del.addEventListener('click', async () => {
      const cartNow = await storageGet('cart') || [];
      cartNow.splice(i, 1);
      await storageSet({ cart: cartNow });
      renderCartArray(itemsContainer, cartNow); // mise à jour immédiate
    });

    root.appendChild(img);
    root.appendChild(info);
    root.appendChild(qty);
    root.appendChild(del);
    itemsContainer.appendChild(root);
  });
}

// --- Flux de rendu
async function renderCart(itemsContainer) {
  const fromSW = await getCartFromSW();
  const cart = Array.isArray(fromSW) ? fromSW : (await storageGet('cart')) || [];
  renderCartArray(itemsContainer, cart);
}

// --- DOMContentLoaded
document.addEventListener('DOMContentLoaded', async () => {
  let itemsContainer = document.getElementById('items');
  if (!itemsContainer) {
    itemsContainer = document.createElement('div');
    itemsContainer.id = 'items';
    document.body.insertBefore(itemsContainer, document.body.firstChild);
  }

  const exportBtn = document.getElementById('exportBtn');
  const clearBtn = document.getElementById('clearBtn');
  const openOptions = document.getElementById('openOptions');

  // Export Excel
  exportBtn?.addEventListener('click', async () => {
    const cart = await storageGet('cart') || [];
    if (!cart.length) return alert('Panier vide');

    const data = cart.map((p, idx) => ({
      'No.': idx + 1,
      'Title': p.title || '',
      'Description': p.description || '',
      'Price': p.price || '',
      'Currency': p.currency || '',
      'Quantity': p.quantity || 1,
      'URL': p.url || '',
      'Images (comma separated)': (p.images || []).join(', '), // correspond au SW
      'Dimensions': p.dimensions || ''
    }));

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(data);
    XLSX.utils.book_append_sheet(wb, ws, 'Panier');
    const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([wbout], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'panier_archi.xlsx';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  // Clear
  clearBtn?.addEventListener('click', async () => {
    if (!confirm('Effacer le panier ?')) return;
    await storageSet({ cart: [] });
    renderCartArray(itemsContainer, []); // mise à jour immédiate
  });

  // Options
  openOptions?.addEventListener('click', () => chrome.runtime.openOptionsPage());

  // Runtime update
  chrome.runtime.onMessage.addListener(msg => {
    if (msg?.type === 'CART_UPDATED') setTimeout(() => renderCart(itemsContainer), 50);
  });

  // Storage fallback
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.cart) renderCart(itemsContainer);
  });

  // Initial render
  renderCart(itemsContainer);
});
