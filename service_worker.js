// service_worker.js - stockage panier et export Excel

// --- Helpers storage
function storageGet(key) { return new Promise(res => chrome.storage.local.get(key, items => res(items[key]))); }
function storageSet(obj) { return new Promise(res => chrome.storage.local.set(obj, () => res())); }

// --- Init panier si absent
(async function init() {
    const cart = await storageGet('cart');
    if (!cart) await storageSet({ cart: [] });
})();

// --- Message listener
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    (async () => {
        if (message.type === 'ADD_PRODUCT') {
            const product = message.product || {};
            product.addedAt = new Date().toISOString();
            product.quantity = product.quantity || 1;
            let cart = (await storageGet('cart')) || [];
            cart.push(product);
            await storageSet({ cart });
            sendResponse({ status: 'ok' });

        } else if (message.type === 'GET_CART') {
            const cart = (await storageGet('cart')) || [];
            sendResponse({ status: 'ok', cart });

        } else if (message.type === 'CLEAR_CART') {
            await storageSet({ cart: [] });
            sendResponse({ status: 'ok' });

        } else if (message.type === 'EXPORT_CART') {
            const cart = (await storageGet('cart')) || [];
            const workbookData = cartToWorksheetData(cart);
            const wb = XLSX.utils.book_new();
            const ws = XLSX.utils.json_to_sheet(workbookData);
            XLSX.utils.book_append_sheet(wb, ws, 'Panier');
            const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
            const blob = new Blob([wbout], { type: 'application/octet-stream' });
            const url = URL.createObjectURL(blob);
            sendResponse({ status: 'ok', url });

        } else {
            sendResponse({ status: 'unknown' });
        }
    })();
    return true; // réponse async
});

// --- Helper : transformer cart en array d'objets pour XLSX
function cartToWorksheetData(cart) {
    return cart.map((p, idx) => ({
        'No.': idx + 1,
        'Title': p.title || '',
        'Description': p.description || '',
        'Price': p.price || '',
        'Currency': p.currency || '',
        'Quantity': p.quantity || 1,
        'URL': p.url || '',
        'Images (comma separated)': (p.images || []).join(', '),
        'Dimensions': p.dimensions || '' // <--- inclus dimensions depuis le content script
    }));
}
