// content_script.js - mini-cart avec capture dimensions depuis le titre

// --- UTIL : safe JSON parse
function safeJSONParse(str) {
    try { return JSON.parse(str); } catch { return null; }
}

// --- Extraction dimensions depuis le title
function extractDimensionsFromTitle(title) {
    if (!title) return null;
    const matches = title.match(/(\d+\.?\d*)\s?(cm|mm|m|inch|in)/gi);
    if (matches && matches.length >= 2) {
        return matches.join(' x ');
    }
    return null;
}

// --- Extraction produit (JSON-LD / Meta / Heuristique)
async function extractProductData() {
    // JSON-LD
    const jsonLD = (() => {
        const scripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]'));
        for (const s of scripts) {
            const data = safeJSONParse(s.innerText);
            if (!data) continue;
            const items = Array.isArray(data) ? data : [data];
            for (const item of items) {
                if (item['@type']?.toLowerCase().includes('product')) {
                    const title = item.name || item.title || document.title;
                    return {
                        title,
                        description: item.description || '',
                        price: item.offers?.price || null,
                        currency: item.offers?.priceCurrency || null,
                        images: item.image ? (Array.isArray(item.image) ? item.image : [item.image]) : [],
                        dimensions: extractDimensionsFromTitle(title),
                        url: location.href
                    };
                }
            }
        }
        return null;
    })();
    if (jsonLD) return jsonLD;

    // Meta fallback
    const meta = (name) => document.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.content || null;
    const title = meta('og:title') || meta('twitter:title') || document.querySelector('h1')?.innerText || document.title;
    const description = meta('og:description') || meta('description') || '';
    const image = meta('og:image');
    const price = meta('product:price:amount') || meta('price') || null;
    const currency = meta('product:price:currency') || null;

    // Heuristique DOM
    const heuristique = (() => {
        const titleEl = document.querySelector('h1') || document.querySelector('[class*="product"] h1') || document.querySelector('[class*="title"]');
        const priceEl = document.querySelector('[class*="price"]') || document.querySelector('[id*="price"]');
        const imgEl = document.querySelector('img')?.src;
        const finalTitle = titleEl?.innerText.trim() || document.title;
        return {
            title: finalTitle,
            price: priceEl?.innerText.trim() || null,
            images: imgEl ? [imgEl] : [],
            dimensions: extractDimensionsFromTitle(finalTitle)
        };
    })();

    return {
        title: title || heuristique.title,
        description: description || '',
        price: price || heuristique.price,
        currency: currency || null,
        images: image ? [image] : heuristique.images,
        dimensions: heuristique.dimensions,
        url: location.href
    };
}

// --- Toast simple
function showToast(msg) {
    const div = document.createElement('div');
    div.textContent = msg;
    Object.assign(div.style, {
        position: 'fixed',
        bottom: '18px',
        right: '18px',
        background: '#254749',
        color: '#fff',
        padding: '10px 16px',
        borderRadius: '8px',
        zIndex: 999999,
        fontSize: '14px',
        opacity: 0,
        transition: 'opacity 0.3s, transform 0.3s'
    });
    document.body.appendChild(div);
    requestAnimationFrame(() => div.style.opacity = 1);
    setTimeout(() => {
        div.style.opacity = 0;
        div.style.transform = 'translateY(-10px)';
        setTimeout(() => div.remove(), 350);
    }, 1800);
}

// --- Mini-cart
function createMiniCart() {
    let cartDiv = document.getElementById('cs-mini-cart');
    if (!cartDiv) {
        cartDiv = document.createElement('div');
        cartDiv.id = 'cs-mini-cart';
        Object.assign(cartDiv.style, {
            position: 'fixed',
            bottom: '60px',
            right: '18px',
            width: '280px',
            maxHeight: '400px',
            overflow: 'hidden',
            background: '#fff',
            border: '1px solid #ccc',
            borderRadius: '8px',
            boxShadow: '0 4px 20px rgba(0,0,0,0.2)',
            zIndex: 999998,
            padding: '10px',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px'
        });
        document.body.appendChild(cartDiv);
    }
    return cartDiv;
}

// --- Update mini-cart
function updateMiniCart(product) {
    const cartDiv = createMiniCart();
    const item = document.createElement('div');
    item.style.display = 'flex';
    item.style.gap = '10px';
    item.style.alignItems = 'center';
    item.style.opacity = 0;
    item.style.transform = 'translateY(10px)';
    item.style.transition = 'opacity 0.4s, transform 0.4s';

    const img = document.createElement('img');
    img.src = product.images[0] || 'icons/icon128.png';
    img.style.width = '50px';
    img.style.height = '50px';
    img.style.objectFit = 'cover';
    img.style.borderRadius = '6px';

    const info = document.createElement('div');
    info.style.flex = '1';
    info.style.display = 'flex';
    info.style.flexDirection = 'column';
    info.style.gap = '2px';

    const title = document.createElement('div');
    title.style.fontWeight = '600';
    title.style.fontSize = '14px';
    title.textContent = product.title || 'Sans titre';

    const price = document.createElement('div');
    price.style.fontSize = '12px';
    price.style.color = '#666';
    price.textContent = `${product.price || ''} ${product.currency || ''}`;

    info.appendChild(title);
    info.appendChild(price);

    if (product.dimensions) {
        const dims = document.createElement('div');
        dims.style.fontSize = '12px';
        dims.style.color = '#666';
        dims.textContent = `Dimensions: ${product.dimensions}`;
        info.appendChild(dims);
    }

    item.appendChild(img);
    item.appendChild(info);
    cartDiv.appendChild(item);

    requestAnimationFrame(() => {
        item.style.opacity = 1;
        item.style.transform = 'translateY(0)';
    });

    // Disparition
    setTimeout(() => {
        item.style.opacity = 0;
        item.style.transform = 'translateY(-10px)';
        setTimeout(() => {
            item.remove();
            if (!cartDiv.querySelector('div')) cartDiv.remove();
        }, 400);
    }, 2500);
}

// --- Envoi produit au SW
function sendProductToBackground(product) {
    chrome.runtime.sendMessage({ type: 'ADD_PRODUCT', product }, resp => {
        if (resp?.status === 'ok') {
            showToast('Produit ajouté au panier');
            updateMiniCart(product);
        } else {
            showToast('Erreur ajout produit');
            console.error('ADD_PRODUCT response', resp);
        }
    });
}

// --- Bouton flottant
function injectAddButton() {
    if (document.getElementById('cs-add-to-cart-btn')) return;
    const btn = document.createElement('button');
    btn.id = 'cs-add-to-cart-btn';
    btn.textContent = 'Ajouter au panier';
    Object.assign(btn.style, {
        position: 'fixed',
        bottom: '18px',
        right: '18px',
        zIndex: 999999,
        background: '#254749',
        color: '#fff',
        border: 'none',
        padding: '10px 16px',
        borderRadius: '8px',
        cursor: 'pointer',
        fontWeight: '600',
        fontSize: '14px',
        boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
        transition: 'transform 0.2s'
    });
    btn.addEventListener('mouseenter', () => btn.style.transform = 'translateY(-2px)');
    btn.addEventListener('mouseleave', () => btn.style.transform = 'translateY(0)');
    btn.addEventListener('click', async e => {
        e.preventDefault();
        const prod = await extractProductData();
        sendProductToBackground(prod);
    });
    document.body.appendChild(btn);
}

// --- Injection
injectAddButton();
