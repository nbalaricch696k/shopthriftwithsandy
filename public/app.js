// Mobile Navigation
const hamburgerMenu = document.getElementById('hamburger-menu');
const sideDrawer = document.getElementById('side-drawer');
const userBtn = document.getElementById('user-btn');
const cartBtnMobile = document.getElementById('cart-btn-mobile');
const cartBadge = document.getElementById('cart-badge');

if (hamburgerMenu) {
  hamburgerMenu.addEventListener('click', () => {
    sideDrawer.classList.toggle('active');
  });
}

// Close drawer when clicking outside
document.addEventListener('click', (e) => {
  if (!sideDrawer.contains(e.target) && !hamburgerMenu.contains(e.target)) {
    sideDrawer.classList.remove('active');
  }
});

// Navigation dropdown
const dropdownToggles = document.querySelectorAll('.dropdown-toggle');
dropdownToggles.forEach(toggle => {
  toggle.addEventListener('click', (e) => {
    const menu = e.target.closest('.nav-dropdown').querySelector('.dropdown-menu');
    menu.classList.toggle('active');
  });
});

// User button navigation
if (userBtn) {
  userBtn.addEventListener('click', () => {
    fetch('/api/session').then(r => r.json()).then(data => {
      if (data.loggedIn) {
        window.location.href = '/account';
      } else {
        window.location.href = '/login';
      }
    });
  });
}

// Mobile Cart Button
if (cartBtnMobile) {
  cartBtnMobile.addEventListener('click', () => {
    cartModal.classList.remove('hidden');
    renderCart();
  });
}

// Update cart badge
function updateCartBadge() {
  const count = cart.reduce((sum, item) => sum + item.qty, 0);
  cartBadge.textContent = count;
}

const productsEl = document.getElementById('products');
const cartBtn = document.getElementById('cart-btn');
const cartCount = document.getElementById('cart-count');
const cartModal = document.getElementById('cart-modal');
const closeCart = document.getElementById('close-cart');
const cartItemsEl = document.getElementById('cart-items');
const cartTotalEl = document.getElementById('cart-total');
const checkoutForm = document.getElementById('checkout-form');
const orderResult = document.getElementById('order-result');

const productModal = document.getElementById('product-modal');
const closeProduct = document.getElementById('close-product');
const modalImage = document.getElementById('modal-image');
const modalTitle = document.getElementById('modal-title');
const modalPrice = document.getElementById('modal-price');
const modalDesc = document.getElementById('modal-desc');
const modalVariants = document.getElementById('modal-variants');
const modalAdd = document.getElementById('modal-add');

let PRODUCTS = [];
let cart = JSON.parse(localStorage.getItem('cart') || '[]');
let activeProduct = null;
let STORE_SETTINGS = {};
let CATEGORY_FILTER = null;

// Video management
let VIDEOS = JSON.parse(localStorage.getItem('videos') || '[]');

// Search functionality
let SEARCH_QUERY = '';

function saveCart(){ 
  localStorage.setItem('cart', JSON.stringify(cart)); 
  renderCartCount(); 
  updateCartBadge();
}
function renderCartCount(){ cartCount.textContent = cart.reduce((s,i)=>s+i.qty,0); }

function normalizeCategorySlug(value) {
  return (value || '').toString().trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9\-]/g, '');
}

function getCategoryFromPath() {
  const path = window.location.pathname.toLowerCase();
  if (path.startsWith('/category/') || path.startsWith('/shop/')) {
    return path.replace(/^\/(category|shop)\//, '').replace(/\/+$/, '');
  }
  return null;
}

function formatCategoryLabel(slug) {
  if (!slug) return 'Featured Products';
  const label = slug.replace(/-/g, ' ');
  return label.replace(/\b\w/g, c => c.toUpperCase());
}

function renderCategoryMenu(menuStructure) {
  const sidebarNav = document.getElementById('sidebarNav');
  if (!sidebarNav || !Array.isArray(menuStructure)) return;

  sidebarNav.innerHTML = '';

  menuStructure.forEach(item => {
    if (Array.isArray(item.children) && item.children.length > 0) {
      const wrapper = document.createElement('div');
      wrapper.className = 'nav-dropdown';

      const parentLink = document.createElement('a');
      parentLink.href = item.path;
      parentLink.className = 'nav-link parent-link';
      parentLink.textContent = item.label;

      const toggleButton = document.createElement('button');
      toggleButton.className = 'dropdown-toggle';
      toggleButton.innerHTML = '<i class="fas fa-chevron-down"></i>';
      toggleButton.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        wrapper.querySelector('.dropdown-menu').classList.toggle('active');
      });

      const submenu = document.createElement('div');
      submenu.className = 'dropdown-menu';

      item.children.forEach(child => {
        const slug = normalizeCategorySlug(child);
        const childLink = document.createElement('a');
        childLink.href = `/shop/${slug}`;
        childLink.className = 'dropdown-item';
        childLink.textContent = child;
        submenu.appendChild(childLink);
      });

      wrapper.appendChild(parentLink);
      wrapper.appendChild(toggleButton);
      wrapper.appendChild(submenu);
      sidebarNav.appendChild(wrapper);
      return;
    }

    const link = document.createElement('a');
    link.href = item.path;
    link.className = 'nav-link';
    link.textContent = item.label;
    sidebarNav.appendChild(link);
  });
}

function fmt(n){ return '$' + n.toFixed(2); }

// Search functions
function performSearch(query) {
  SEARCH_QUERY = query.toLowerCase().trim();
  renderProducts();
}

function filterProducts(products) {
  if (!SEARCH_QUERY) return products;
  
  return products.filter(product => {
    const name = product.name.toLowerCase();
    const description = product.description.toLowerCase();
    const category = (product.category || '').toLowerCase();
    const tags = (product.tags || []).join(' ').toLowerCase();
    
    return name.includes(SEARCH_QUERY) || 
           description.includes(SEARCH_QUERY) || 
           category.includes(SEARCH_QUERY) || 
           tags.includes(SEARCH_QUERY);
  });
}

function renderLoadingSkeletons(count = 6) {
  const slideshowEl = document.getElementById('product-slideshow');
  const otherProductsEl = document.getElementById('other-products');
  if (slideshowEl) {
    slideshowEl.innerHTML = '';
    for (let i = 0; i < Math.min(3, count); i += 1) {
      const skeleton = document.createElement('div');
      skeleton.className = 'card skeleton-card';
      skeleton.innerHTML = `
        <div class="skeleton-image"></div>
        <div class="skeleton-text"></div>
        <div class="skeleton-text short"></div>
      `;
      slideshowEl.appendChild(skeleton);
    }
  }
  if (otherProductsEl) {
    otherProductsEl.innerHTML = '';
    for (let i = 0; i < count; i += 1) {
      const skeleton = document.createElement('div');
      skeleton.className = 'card skeleton-card';
      skeleton.innerHTML = `
        <div class="skeleton-image"></div>
        <div class="skeleton-text"></div>
        <div class="skeleton-text"></div>
      `;
      otherProductsEl.appendChild(skeleton);
    }
}

// Video functions
function renderVideos() {
  const videoGrid = document.querySelector('.video-grid');
  if (!videoGrid) return;

  videoGrid.innerHTML = '';

  // Default videos if none are stored
  const defaultVideos = [
    {
      id: 'style-showcase',
      title: 'Style Showcase',
      description: 'Discover our latest fashion trends',
      poster: 'https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=400&q=80',
      src: ''
    },
    {
      id: 'behind-scenes',
      title: 'Behind the Scenes',
      description: 'See how we curate our collection',
      poster: 'https://images.unsplash.com/photo-1445205170230-053b83016050?w=400&q=80',
      src: ''
    },
    {
      id: 'customer-stories',
      title: 'Customer Stories',
      description: 'Hear from our satisfied customers',
      poster: 'https://images.unsplash.com/photo-1441984904996-e0b6ba687e04?w=400&q=80',
      src: ''
    }
  ];

  const videosToShow = VIDEOS.length > 0 ? VIDEOS : defaultVideos;

  videosToShow.forEach(video => {
    const videoItem = document.createElement('div');
    videoItem.className = 'video-item';
    videoItem.innerHTML = `
      <video controls poster="${video.poster || 'https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=400&q=80'}">
        <source src="${video.src || ''}" type="video/mp4">
        Your browser does not support the video tag.
      </video>
      <div class="video-info">
        <h4>${video.title}</h4>
        <p>${video.description}</p>
      </div>
    `;
    videoGrid.appendChild(videoItem);
  });
}

// Function to add/update videos (for admin use)
function updateVideo(index, videoData) {
  VIDEOS[index] = { ...VIDEOS[index], ...videoData };
  localStorage.setItem('videos', JSON.stringify(VIDEOS));
  renderVideos();
}

// Just Arrived Products Management
let WISHLIST = JSON.parse(localStorage.getItem('wishlist') || '[]');

function renderJustArrivedProducts() {
  const justArrivedGrid = document.querySelector('.just-arrived-grid');
  if (!justArrivedGrid) return;

  justArrivedGrid.innerHTML = '';

  // Use the first 4 products for "Just Arrived" section
  const arrivedProducts = PRODUCTS.slice(0, 4);

  arrivedProducts.forEach((product, index) => {
    const isInWishlist = WISHLIST.includes(product.id);
    const isHot = index === 1 || index === 3; // Add HOT badge to 2nd and 4th items

    const card = document.createElement('div');
    card.className = 'arrived-product-card';

    const symbol = product.currency === 'GHS' ? '₵' : '$';
    let priceHtml = `<span class="arrived-product-price">${symbol}${product.price.toFixed(2)}</span>`;
    if (product.discount && product.discount > 0) {
      const discountedPrice = (product.price * (1 - product.discount / 100)).toFixed(2);
      priceHtml = `<span class="arrived-product-price">${symbol}${discountedPrice}</span>`;
    }

    card.innerHTML = `
      <div class="arrived-product-image">
        <img src="${product.image}" alt="${product.name}" />
        ${isHot ? '<div class="hot-badge">HOT</div>' : ''}
        <div class="arrived-product-overlay" data-id="${product.id}">
          <div class="overlay-icon">
            <i class="fas fa-eye"></i>
          </div>
        </div>
      </div>
      <div class="arrived-product-info">
        <div class="arrived-product-category">Fashion</div>
        <div class="arrived-product-header">
          <h3 class="arrived-product-name">${product.name}</h3>
          <button class="wishlist-btn ${isInWishlist ? 'active' : ''}" data-id="${product.id}">
            <i class="fas fa-heart"></i>
          </button>
        </div>
        <div class="star-rating">
          <span class="star">★</span>
          <span class="star">★</span>
          <span class="star">★</span>
          <span class="star">★</span>
          <span class="star">☆</span>
          <span class="rating-text">(4.2)</span>
        </div>
        ${priceHtml}
      </div>
    `;

    justArrivedGrid.appendChild(card);
  });

  // Add event listeners
  document.querySelectorAll('.arrived-product-overlay').forEach(overlay => {
    overlay.addEventListener('click', (e) => {
      const productId = e.currentTarget.dataset.id;
      openProduct(productId);
    });
  });

  document.querySelectorAll('.wishlist-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const productId = e.currentTarget.dataset.id;
      toggleWishlist(productId, e.currentTarget);
    });
  });
}

function toggleWishlist(productId, button) {
  const index = WISHLIST.indexOf(productId);
  if (index > -1) {
    WISHLIST.splice(index, 1);
    button.classList.remove('active');
  } else {
    WISHLIST.push(productId);
    button.classList.add('active');
  }
  localStorage.setItem('wishlist', JSON.stringify(WISHLIST));
}

async function loadProducts(categorySlug) {
  const query = categorySlug ? `?category=${encodeURIComponent(categorySlug)}` : '';
  const res = await fetch(`/api/products${query}`);
  PRODUCTS = await res.json();

  const sectionTitle = document.getElementById('productSectionTitle');
  if (sectionTitle) {
    sectionTitle.textContent = categorySlug ? formatCategoryLabel(categorySlug) : 'Featured Products';
  }

  if (categorySlug && Array.isArray(PRODUCTS) && PRODUCTS.length === 0) {
    const otherProductsEl = document.getElementById('other-products');
    otherProductsEl.innerHTML = `<div class="empty-state"><h3>New Items Coming Soon</h3><p>We are adding products for ${formatCategoryLabel(categorySlug)}. Check back soon!</p></div>`;
    renderJustArrivedProducts();
    return;
  }

  renderProducts();
  renderJustArrivedProducts();
}

function renderProducts(){
  const otherProductsEl = document.getElementById('other-products');
  otherProductsEl.innerHTML = '';

  if (PRODUCTS.length === 0) return;

  PRODUCTS.forEach(p => {
    const card = document.createElement('article');
    card.className = 'product-card';
    const symbol = p.currency === 'GHS' ? '₵' : '$';
    card.innerHTML = `
      <div class="card-image">
        <img src="${p.image}" alt="${p.name}" />
        <button class="quick-action" data-id="${p.id}" title="Add to Wishlist">
          <i class="fas fa-heart"></i>
        </button>
        <span class="status-badge">${p.status || ''}</span>
      </div>
      <div class="card-body">
        <h3>${p.name}</h3>
        <div class="star-rating">
          <i class="fas fa-star"></i>
          <i class="fas fa-star"></i>
          <i class="fas fa-star"></i>
          <i class="fas fa-star"></i>
          <i class="far fa-star"></i>
        </div>
        <div class="card-footer">
          <span class="price">${symbol}${p.price.toFixed(2)}</span>
          <button class="btn btn-outline view" data-id="${p.id}">Quick View</button>
        </div>
      </div>
    `;
    otherProductsEl.appendChild(card);
  });

  document.querySelectorAll('.quick-action').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const productId = Number(e.currentTarget.dataset.id);
      toggleWishlist(productId, e.currentTarget);
      e.currentTarget.classList.toggle('active');
    });
  });

  document.querySelectorAll('.view').forEach(b => b.addEventListener('click', e => {
    const id = Number(e.currentTarget.dataset.id);
    openProduct(id);
  }));
}

let currentSlide = 0;
let totalSlides = 0;

function initCarousel() {
  const slideshowEl = document.getElementById('product-slideshow');
  const prevBtn = document.getElementById('prev-btn');
  const nextBtn = document.getElementById('next-btn');

  // Clear existing slides and add all products to carousel
  slideshowEl.innerHTML = '';

  PRODUCTS.forEach(p => {
    const el = document.createElement('div');
    el.className = 'card';
    const symbol = p.currency === 'GHS' ? '₵' : '$';
    let priceHtml = `<div class="price">${symbol}${p.price.toFixed(2)}</div>`;
    if (p.discount && p.discount > 0) {
      const discountedPrice = (p.price * (1 - p.discount / 100)).toFixed(2);
      priceHtml = `
        <div class="price-promo">
          <span class="original-price">${symbol}${p.price.toFixed(2)}</span>
          <span class="sale-price">${symbol}${discountedPrice}</span>
          <span class="discount-badge">-${p.discount}%</span>
        </div>
      `;
    }
    el.innerHTML = `
      <img src="${p.image}" alt="${p.name}" />
      <h3>${p.name}</h3>
      <p>${p.description}</p>
      <div class="meta">
        ${priceHtml}
        <div>
          <button data-id="${p.id}" class="btn btn-primary view">View</button>
        </div>
      </div>
    `;
    slideshowEl.appendChild(el);
  });

  totalSlides = PRODUCTS.length;
  currentSlide = 0;
  updateSlidePosition();

  // Add navigation event listeners
  prevBtn.addEventListener('click', () => {
    currentSlide = (currentSlide - 1 + totalSlides) % totalSlides;
    updateSlidePosition();
  });

  nextBtn.addEventListener('click', () => {
    currentSlide = (currentSlide + 1) % totalSlides;
    updateSlidePosition();
  });

  // Auto-play functionality
  setInterval(() => {
    currentSlide = (currentSlide + 1) % totalSlides;
    updateSlidePosition();
  }, 5000); // Change slide every 5 seconds
}

function updateSlidePosition() {
  const slideshowEl = document.getElementById('product-slideshow');
  const translateX = -currentSlide * 100;
  slideshowEl.style.transform = `translateX(${translateX}%)`;
}

function openProduct(id){
  const p = PRODUCTS.find(x=>x.id===id);
  if(!p) return;
  activeProduct = p;
  modalImage.src = p.image;
  modalTitle.textContent = p.name;
  // Show discounted price if available
  if (p.discount && p.discount > 0) {
    const discountedPrice = (p.price * (1 - p.discount / 100)).toFixed(2);
    modalPrice.innerHTML = `<span style="text-decoration: line-through; color: #999; font-size: 0.9rem;">${fmt(p.price)}</span> <strong style="color: #e91e8c;">${fmt(discountedPrice)} (-${p.discount}%)</strong>`;
  } else {
    modalPrice.textContent = fmt(p.price);
  }
  modalDesc.textContent = p.description;
  modalVariants.innerHTML = '';
  if(p.sizes && p.sizes.length){
    const sizeRow = document.createElement('div');
    sizeRow.innerHTML = '<strong>Size</strong>';
    p.sizes.forEach(s=>{
      const btn = document.createElement('button'); btn.textContent = s; btn.className='btn-variant';
      btn.dataset.size = s; btn.addEventListener('click', ()=>selectVariant('size', s, btn));
      sizeRow.appendChild(btn);
    });
    modalVariants.appendChild(sizeRow);
  }
  if(p.colors && p.colors.length){
    const colorRow = document.createElement('div');
    colorRow.innerHTML = '<strong>Color</strong>';
    p.colors.forEach(c=>{
      const btn = document.createElement('button'); btn.textContent = c; btn.className='btn-variant';
      btn.dataset.color = c; btn.addEventListener('click', ()=>selectVariant('color', c, btn));
      colorRow.appendChild(btn);
    });
    modalVariants.appendChild(colorRow);
  }
  productModal.classList.remove('hidden');
}

function selectVariant(type, val, btn){
  // simple visual toggle
  btn.parentElement.querySelectorAll('.btn-variant').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');
}

modalAdd.addEventListener('click', ()=>{
  if(!activeProduct) return;
  addToCart(activeProduct);
  productModal.classList.add('hidden');
});

// Add to cart function (used by multiple features)
function addToCart(product) {
  if (!product || !product.id) return;
  const id = product.id;
  const item = cart.find(i=>i.id===id);
  if(item) item.qty++;
  else cart.push({ id, qty:1 });
  saveCart();
}

closeProduct.addEventListener('click', ()=> productModal.classList.add('hidden'));

function renderCart(){
  cartItemsEl.innerHTML='';
  if(cart.length===0){ cartItemsEl.innerHTML='<p>Your cart is empty.</p>'; cartTotalEl.textContent=''; return; }
  let total=0;
  cart.forEach(ci=>{
    const p = PRODUCTS.find(x=>x.id===ci.id) || {name:ci.id,price:0,image:''};
    const row = document.createElement('div');
    row.innerHTML = `
      <img src="${p.image}" alt="${p.name}" />
      <div style="flex:1">
        <div>${p.name}</div>
        <div>${fmt(p.price)} × ${ci.qty}</div>
      </div>
      <div>
        <button class="dec" data-id="${ci.id}">-</button>
        <button class="inc" data-id="${ci.id}">+</button>
      </div>
    `;
    cartItemsEl.appendChild(row);
    total += (p.price || 0) * ci.qty;
  });
  cartTotalEl.textContent = 'Total: ' + fmt(total);
  document.querySelectorAll('.dec').forEach(b=>b.addEventListener('click',e=>{
    const id = e.currentTarget.dataset.id; changeQty(id,-1);
  }));
  document.querySelectorAll('.inc').forEach(b=>b.addEventListener('click',e=>{
    const id = e.currentTarget.dataset.id; changeQty(id,1);
  }));
}

function changeQty(id, delta){
  const item = cart.find(i=>i.id===id);
  if(!item) return;
  item.qty += delta;
  if(item.qty <= 0) cart = cart.filter(i=>i.id!==id);
  saveCart(); renderCart();
}

cartBtn.addEventListener('click', ()=>{ cartModal.classList.remove('hidden'); renderCart(); });
closeCart.addEventListener('click', ()=> cartModal.classList.add('hidden'));

checkoutForm.addEventListener('submit', async e=>{
  e.preventDefault();
  if(cart.length===0) return alert('Cart is empty');
  const form = new FormData(checkoutForm);
  const customer = {
    name: form.get('name'),
    email: form.get('email'),
    address: form.get('address'),
    phone: form.get('phone') || '' // Add phone if available
  };
  
  // Calculate total
  const totalAmount = cart.reduce((sum, item) => {
    const product = PRODUCTS.find(p => p.id === item.id) || { price: 0 };
    return sum + (product.price || 0) * item.qty;
  }, 0);
  
  // Prepare metadata
  const metadata = {
    customerName: customer.name,
    phone: customer.phone,
    productName: cart.map(item => {
      const product = PRODUCTS.find(p => p.id === item.id);
      return product ? product.name : item.id;
    }).join(', '),
    size: cart.map(item => item.size || 'N/A').join(', '),
    quantity: cart.reduce((sum, item) => sum + item.qty, 0),
    items: cart
  };
  
  try {
    const res = await fetch('/pay', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({
        email: customer.email,
        amount: totalAmount,
        metadata
      })
    });
    const data = await res.json();
    if(data.success){
      // Redirect to Paystack
      window.location.href = data.authorization_url;
    } else {
      orderResult.textContent = 'Payment failed: ' + (data.error || 'unknown');
    }
  } catch (error) {
    orderResult.textContent = 'Payment error: ' + error.message;
  }
});

async function loadStoreInfo(){
  CATEGORY_FILTER = getCategoryFromPath();
  try {
    const res = await fetch('/api/store-info');
    const info = await res.json();
    STORE_SETTINGS = info;
    if(document.getElementById('storeTagline')) document.getElementById('storeTagline').textContent = info.storeTagline;
    document.title = info.storeName;

    if(document.getElementById('contactEmail')) document.getElementById('contactEmail').textContent = info.contactEmail || '';
    if(document.getElementById('contactPhone')) document.getElementById('contactPhone').textContent = info.contactPhone || '';
    if(document.getElementById('contactAddress')) document.getElementById('contactAddress').textContent = info.contactAddress || '';
    if(document.getElementById('footerStoreName')) document.getElementById('footerStoreName').textContent = info.storeName || '';

    let socials = '';
    if(info.contactInstagram) socials += `<a href="${info.contactInstagram}" target="_blank">Instagram</a> `;
    if(info.contactFacebook) socials += `<a href="${info.contactFacebook}" target="_blank">Facebook</a>`;
    if(socials && document.getElementById('contactSocial')) {
      document.getElementById('contactSocial').innerHTML = `<strong>Follow us:</strong> ${socials}`;
    }

    renderCategoryMenu(info.menuStructure || [
      { label: 'Home', path: '/' },
      { label: 'Essentials', path: '/shop/essentials', children: ['Stocks', 'Beanies', 'Underwears'] },
      { label: 'Jerseys', path: '/shop/jerseys' },
      { label: 'T-Shirts', path: '/shop/t-shirts' },
      { label: 'Tracksuits', path: '/shop/tracksuits' },
      { label: 'Contact Us', path: '/contact' }
    ]);

    const heroVideo = document.getElementById('heroVideo');
    if (heroVideo && info.heroVideoUrl) {
      heroVideo.src = info.heroVideoUrl;
      heroVideo.load();
    }

    // Update status banner
    updateStoreStatus(info);
  } catch(e) { console.error('Error loading store info:', e); }
  loadProducts(CATEGORY_FILTER);
  if (window.location.pathname.toLowerCase().startsWith('/contact')) {
    const contactSection = document.getElementById('contact');
    if (contactSection) {
      contactSection.scrollIntoView({ behavior: 'smooth' });
    }
  }
}

function updateStoreStatus(settings) {
  const statusEl = document.getElementById('store-status');
  if(!statusEl) return;
  if(settings.temporaryClosed) {
    statusEl.textContent = 'Store is temporarily closed';
    statusEl.style.background = '#ffe6f2';
    statusEl.style.color = '#c7175f';
    return;
  }
  const now = new Date();
  const [openH, openM] = (settings.openTime || '00:00').split(':').map(Number);
  const [closeH, closeM] = (settings.closeTime || '23:59').split(':').map(Number);
  const openDate = new Date(now);
  openDate.setHours(openH, openM,0,0);
  const closeDate = new Date(now);
  closeDate.setHours(closeH, closeM,0,0);

  if(now >= openDate && now <= closeDate) {
    statusEl.textContent = `Open today (${settings.openTime} - ${settings.closeTime})`;
    statusEl.style.background = '#e6ffe6';
    statusEl.style.color = '#2c662d';
  } else {
    statusEl.textContent = `Closed (opens ${settings.openTime})`;
    statusEl.style.background = '#ffe6f2';
    statusEl.style.color = '#c7175f';
  }
}

function setActiveSidebarLink() {
  const activeSlug = getCategoryFromPath();
  document.querySelectorAll('.nav-link, .dropdown-item').forEach(link => {
    const href = link.getAttribute('href') || '';
    const slug = normalizeCategorySlug(href.replace(/^(\/category\/|\/shop\/)/, ''));
    let isActive = (href === '/' && !activeSlug) || (slug && slug === activeSlug);

    if (link.classList.contains('parent-link') && normalizeCategorySlug(href.replace(/^(\/category\/|\/shop\/)/, '')) === 'essentials') {
      const essentialsSlugs = ['stocks', 'beanies', 'underwears'];
      if (activeSlug && essentialsSlugs.includes(activeSlug)) {
        isActive = true;
      }
    }

    link.classList.toggle('active', isActive);

    if (link.classList.contains('dropdown-item')) {
      const parentDropdown = link.closest('.nav-dropdown');
      if (isActive) {
        parentDropdown?.querySelector('.dropdown-menu')?.classList.add('active');
      }
    }
  });
}

function navigateTo(path) {
  if (window.location.pathname === path) return;
  window.history.pushState({}, '', path);
  CATEGORY_FILTER = getCategoryFromPath();
  if (path.startsWith('/contact')) {
    const contactSection = document.getElementById('contact');
    if (contactSection) {
      contactSection.scrollIntoView({ behavior: 'smooth' });
    }
  } else {
    loadProducts(CATEGORY_FILTER);
  }
  setActiveSidebarLink();
  sideDrawer.classList.remove('active');
}

function setupSidebarNavigation() {
  document.addEventListener('click', (e) => {
    const target = e.target.closest('a');
    if (!target) return;
    const href = target.getAttribute('href');
    if (!href || href.startsWith('http') || href.startsWith('#')) return;
    if (href.startsWith('/shop/') || href.startsWith('/category/') || href === '/' || href === '/contact') {
      e.preventDefault();
      navigateTo(href);
    }
  });
}

window.addEventListener('popstate', () => {
  CATEGORY_FILTER = getCategoryFromPath();
  if (window.location.pathname.toLowerCase().startsWith('/contact')) {
    const contactSection = document.getElementById('contact');
    if (contactSection) contactSection.scrollIntoView({ behavior: 'smooth' });
  } else {
    loadProducts(CATEGORY_FILTER);
  }
  setActiveSidebarLink();
});

function registerContactForm() {
  const contactForm = document.getElementById('contact-form');
  const contactResult = document.getElementById('contact-result');
  if (!contactForm) return;
  contactForm.addEventListener('submit', (e) => {
    e.preventDefault();
    contactResult.textContent = 'Message sent. Thank you for reaching out!';
    contactResult.classList.add('success');
    contactForm.reset();
  });
}

loadProducts();
loadStoreInfo();
renderVideos();
renderCartCount();
updateCartBadge();
setupSidebarNavigation();
registerContactForm();

// Manual refresh button
const refreshBtn = document.getElementById('refreshBtn');
if (refreshBtn) {
  refreshBtn.addEventListener('click', () => {
    const icon = refreshBtn.querySelector('i');
    icon.style.animation = 'spin 1s linear';
    const categorySlug = getCategoryFromPath();
    loadProducts(categorySlug).then(() => {
      icon.style.animation = 'none';
    });
  });
}

// Handle smooth scroll for contact link (for pages that have it)
document.querySelectorAll('a[href="/#contact"], a[href*="/contact"]').forEach(link => {
  link.addEventListener('click', (e) => {
    if (link.getAttribute('href') === '/#contact') {
      e.preventDefault();
      const contactSection = document.getElementById('contact');
      if (contactSection) {
        contactSection.scrollIntoView({ behavior: 'smooth' });
      } else {
        // If contact section doesn't exist on current page, navigate to home
        window.location.href = '/#contact';
      }
      // Close drawer if open
      if (sideDrawer) sideDrawer.classList.remove('active');
    }
  });
});

// Add spin animation to styles dynamically
const style = document.createElement('style');
style.textContent = `
  @keyframes spin {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }
`;
document.head.appendChild(style);

// Search functionality
const searchInput = document.getElementById('searchInput');
const searchBtn = document.getElementById('searchBtn');

if (searchBtn) {
  searchBtn.addEventListener('click', () => {
    const query = searchInput ? searchInput.value : '';
    if (query.trim()) {
      performSearch(query);
      // Close drawer after search
      if (sideDrawer) sideDrawer.classList.remove('active');
    }
  });
}

if (searchInput) {
  searchInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      const query = searchInput.value;
      if (query.trim()) {
        performSearch(query);
        // Close drawer after search
        if (sideDrawer) sideDrawer.classList.remove('active');
      }
    }
  });
}

// Wishlist button functionality
const wishlistBtn = document.getElementById('wishlist-btn');
if (wishlistBtn) {
  wishlistBtn.addEventListener('click', () => {
    window.location.href = '/wishlist';
  });
}

// Create and show wishlist modal (kept for alternative use)
function showWishlistModal() {
  // Remove existing modal if any
  const existingModal = document.getElementById('wishlist-modal');
  if (existingModal) existingModal.remove();

  const modal = document.createElement('div');
  modal.id = 'wishlist-modal';
  modal.className = 'modal';
  modal.style.zIndex = '300';

  const content = document.createElement('div');
  content.className = 'modal-content';
  content.style.maxWidth = '600px';

  const closeBtn = document.createElement('button');
  closeBtn.className = 'modal-close';
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', () => modal.remove());

  const title = document.createElement('h2');
  title.textContent = 'My Wishlist';
  title.style.marginBottom = '1.5rem';

  const itemsContainer = document.createElement('div');
  itemsContainer.id = 'wishlist-items';
  itemsContainer.style.display = 'flex';
  itemsContainer.style.flexDirection = 'column';
  itemsContainer.style.gap = '1rem';

  if (WISHLIST.length === 0) {
    itemsContainer.innerHTML = '<p style="text-align: center; color: #999; padding: 2rem;">Your wishlist is empty</p>';
  } else {
    WISHLIST.forEach(productId => {
      const product = PRODUCTS.find(p => p.id === productId);
      if (!product) return;

      const item = document.createElement('div');
      item.style.display = 'flex';
      item.style.gap = '1rem';
      item.style.padding = '1rem';
      item.style.border = '1px solid #e5e7eb';
      item.style.borderRadius = '8px';
      item.style.alignItems = 'flex-start';

      const img = document.createElement('img');
      img.src = product.image;
      img.alt = product.name;
      img.style.width = '80px';
      img.style.height = '80px';
      img.style.objectFit = 'cover';
      img.style.borderRadius = '6px';
      img.style.cursor = 'pointer';
      img.addEventListener('click', () => {
        modal.remove();
        openProductModal(productId);
      });

      const info = document.createElement('div');
      info.style.flex = '1';

      const nameEl = document.createElement('h4');
      nameEl.textContent = product.name;
      nameEl.style.margin = '0 0 0.5rem 0';
      nameEl.style.cursor = 'pointer';
      nameEl.addEventListener('click', () => {
        modal.remove();
        openProductModal(productId);
      });

      const priceEl = document.createElement('p');
      const symbol = product.currency === 'GHS' ? '₵' : '$';
      priceEl.textContent = `${symbol}${product.price.toFixed(2)}`;
      priceEl.style.margin = '0 0 0.5rem 0';
      priceEl.style.fontWeight = '600';

      const removeBtn = document.createElement('button');
      removeBtn.textContent = 'Remove from Wishlist';
      removeBtn.className = 'btn btn-secondary';
      removeBtn.style.padding = '0.5rem 1rem';
      removeBtn.style.fontSize = '0.9rem';
      removeBtn.addEventListener('click', () => {
        WISHLIST = WISHLIST.filter(id => id !== productId);
        localStorage.setItem('wishlist', JSON.stringify(WISHLIST));
        showWishlistModal(); // Refresh modal
        renderJustArrivedProducts(); // Update heart icons
      });

      info.appendChild(nameEl);
      info.appendChild(priceEl);
      info.appendChild(removeBtn);

      item.appendChild(img);
      item.appendChild(info);
      itemsContainer.appendChild(item);
    });
  }

  content.appendChild(closeBtn);
  content.appendChild(title);
  content.appendChild(itemsContainer);
  modal.appendChild(content);

  document.body.appendChild(modal);

  // Close modal when clicking outside
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.remove();
  });
}

// Helper function to open product modal
function openProductModal(productId) {
  const product = PRODUCTS.find(p => p.id === productId);
  if (!product) return;

  activeProduct = product;
  modalImage.src = product.image;
  modalTitle.textContent = product.name;
  const symbol = product.currency === 'GHS' ? '₵' : '$';
  let priceHtml = `${symbol}${product.price.toFixed(2)}`;
  if (product.discount && product.discount > 0) {
    const discountedPrice = (product.price * (1 - product.discount / 100)).toFixed(2);
    priceHtml = `<span style="text-decoration: line-through; color: #999;">${symbol}${product.price.toFixed(2)}</span> <strong style="color: #e91e8c;">${symbol}${discountedPrice} (-${product.discount}%)</strong>`;
  }
  modalPrice.innerHTML = priceHtml;
  modalDesc.textContent = product.description;

  let variantsHtml = '';
  if (product.sizes && product.sizes.length > 0) {
    variantsHtml += '<strong>Sizes:</strong> ' + product.sizes.join(', ') + '<br>';
  }
  if (product.colors && product.colors.length > 0) {
    variantsHtml += '<strong>Colors:</strong> ' + product.colors.join(', ');
  }
  modalVariants.innerHTML = variantsHtml;

  productModal.classList.remove('hidden');
}

// Auto-refresh products every 30 seconds to reflect admin changes
setInterval(() => {
  const categorySlug = getCategoryFromPath();
  const query = categorySlug ? `?category=${encodeURIComponent(categorySlug)}` : '';
  fetch(`/api/products${query}`)
    .then(r => r.json())
    .then(newProducts => {
      // Check if products have changed (new items added, removed, or modified)
      if (JSON.stringify(newProducts) !== JSON.stringify(PRODUCTS)) {
        PRODUCTS = newProducts;
        renderProducts();
        renderJustArrivedProducts();
      }
    })
    .catch(err => console.error('Product refresh error:', err));
}, 30000);

// Welcome Modal Functionality
function showWelcomeModal() {
  // Check if user has already seen the welcome modal
  if (localStorage.getItem('welcomeModalShown')) {
    return;
  }

  const modal = document.createElement('div');
  modal.className = 'welcome-modal-overlay';
  modal.innerHTML = `
    <div class="welcome-modal">
      <div class="welcome-modal-header">
        <h2>Welcome to Sandy's Thrifts! 🎉</h2>
        <button class="welcome-modal-close" onclick="closeWelcomeModal()">&times;</button>
      </div>
      <div class="welcome-modal-content">
        <p class="welcome-subtitle">Discover amazing deals on quality second-hand items</p>
        <div class="welcome-features">
          <div class="feature-item">
            <i class="fas fa-tags"></i>
            <span>Great Prices</span>
          </div>
          <div class="feature-item">
            <i class="fas fa-shipping-fast"></i>
            <span>Fast Shipping</span>
          </div>
          <div class="feature-item">
            <i class="fas fa-heart"></i>
            <span>Wishlist & Save</span>
          </div>
          <div class="feature-item">
            <i class="fas fa-user-shield"></i>
            <span>Secure Payments</span>
          </div>
        </div>
        <div class="welcome-actions">
          <button class="btn btn-primary welcome-btn" onclick="redirectToRegister()">
            <i class="fas fa-user-plus"></i> Create Account
          </button>
          <button class="btn btn-secondary welcome-btn" onclick="redirectToLogin()">
            <i class="fas fa-sign-in-alt"></i> Login
          </button>
          <button class="btn btn-outline welcome-btn" onclick="closeWelcomeModal()">
            <i class="fas fa-shopping-bag"></i> Continue as Guest
          </button>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(modal);
}

function closeWelcomeModal() {
  const modal = document.querySelector('.welcome-modal-overlay');
  if (modal) {
    modal.remove();
    localStorage.setItem('welcomeModalShown', 'true');
  }
}

function redirectToRegister() {
  closeWelcomeModal();
  window.location.href = '/register.html';
}

function redirectToLogin() {
  closeWelcomeModal();
  window.location.href = '/login.html';
}

// Show welcome modal on page load (with slight delay for better UX)
document.addEventListener('DOMContentLoaded', () => {
  setTimeout(showWelcomeModal, 1000);
});
