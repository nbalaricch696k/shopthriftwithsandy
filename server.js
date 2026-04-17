const express = require('express');
const fs = require('fs');
const path = require('path');
const cors = require('cors');
const nodemailer = require('nodemailer');
const bcrypt = require('bcrypt');
const session = require('express-session');
const axios = require('axios');
const multer = require('multer');
const cloudinary = require('cloudinary').v2;
const { Readable } = require('stream');
const crypto = require('crypto');

require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Session middleware
app.use(session({
  secret: 'sandy-thrifts-secret-key', // Change this to a secure random string
  resave: false,
  saveUninitialized: false,
  cookie: { secure: false } // Set to true if using HTTPS
}));

const DATA_DIR = path.join(__dirname, 'data');
const PRODUCTS_FILE = path.join(DATA_DIR, 'products.json');
const ORDERS_FILE = path.join(DATA_DIR, 'orders.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const USERS_FILE = path.join(DATA_DIR, 'users.json');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024 }
});

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

function uploadVideoToCloudinary(buffer, filename) {
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream({
      resource_type: 'video',
      folder: 'snytrfs/hero',
      public_id: `hero_${Date.now()}`,
      overwrite: true,
      chunk_size: 6000000,
      eager: [
        { width: 720, height: 1280, crop: 'fill', format: 'mp4' },
        { width: 480, height: 853, crop: 'fill', format: 'mp4' }
      ]
    }, (error, result) => {
      if (error) return reject(error);
      resolve(result);
    });

    const readable = Readable.from(buffer);
    readable.pipe(uploadStream);
  });
}

async function triggerCacheClearHook() {
  const hookUrl = process.env.CACHE_CLEAR_HOOK_URL || process.env.VERCEL_DEPLOY_HOOK || process.env.RENDER_DEPLOY_HOOK;
  if (!hookUrl) return;
  try {
    await axios.post(hookUrl, {});
  } catch (error) {
    console.warn('Cache clear hook failed:', error.message || error);
  }
}

// Admin session check middleware
function requireAdmin(req, res, next) {
  if (req.session.adminLoggedIn) {
    return next();
  }
  res.redirect('/admin');
}

function readJSON(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return null;
  }
}

function writeJSON(file, obj) {
  fs.writeFileSync(file, JSON.stringify(obj, null, 2), 'utf8');
}

// Function to provision initial admin account
async function provisionInitialAdmin(adminEmail, defaultPassword = 'admin123') {
  const settings = readJSON(SETTINGS_FILE) || {};
  
  if (settings.adminUsername && settings.adminPasswordHash) {
    console.log('Admin already provisioned');
    return { success: false, message: 'Admin already exists' };
  }
  
  // Generate unique username from email (before @)
  const username = adminEmail.split('@')[0] + '_admin';
  
  // Hash the password
  const hashedPassword = await bcrypt.hash(defaultPassword, 10);
  
  settings.adminUsername = username;
  settings.adminEmail = adminEmail;
  settings.adminPasswordHash = hashedPassword;
  settings.createdAt = new Date().toISOString();
  
  // Remove old plain password if exists
  delete settings.adminPassword;
  
  writeJSON(SETTINGS_FILE, settings);
  
  console.log(`Initial admin provisioned: Username: ${username}, Email: ${adminEmail}`);
  return { success: true, username, email: adminEmail, message: 'Admin provisioned successfully' };
}

// Email transporter configuration
// For Gmail: Use an App Password (https://myaccount.google.com/apppasswords)
// For other services: Update host, port, user, and pass
const transporter = nodemailer.createTransport({
  host: process.env.EMAIL_HOST || 'smtp.gmail.com',
  port: process.env.EMAIL_PORT || 587,
  secure: process.env.EMAIL_SECURE === 'true' || false,
  auth: {
    user: process.env.EMAIL_USER || 'your-email@gmail.com',
    pass: process.env.EMAIL_PASS || 'your-app-password'
  }
});

// Send confirmation email with estimated delivery date
async function sendOrderConfirmationEmail(order, estimatedDeliveryDate) {
  try {
    const itemsList = order.items.map(item => 
      `- ${item.name} x${item.quantity} @ $${item.price}`
    ).join('\n');
    
    const totalAmount = order.items.reduce((sum, item) => sum + (item.price * item.quantity), 0).toFixed(2);

    const mailOptions = {
      from: process.env.EMAIL_USER || 'your-email@gmail.com',
      to: order.customerEmail,
      subject: 'Order Confirmation - Thank You!',
      html: `
        <h2>Thank you for your purchase!</h2>
        <p>Hi ${order.customerName || 'Valued Customer'},</p>
        <p>Your order has been confirmed and is being prepared for shipment.</p>
        
        <h3>Order Details:</h3>
        <p><strong>Order ID:</strong> ${order.id}</p>
        <p><strong>Items:</strong></p>
        <pre>${itemsList}</pre>
        
        <p><strong>Total Amount:</strong> $${totalAmount}</p>
        <p><strong>Estimated Delivery Date:</strong> ${estimatedDeliveryDate}</p>
        
        <p>We'll send you a tracking number as soon as your order ships.</p>
        <p>Thank you for shopping with us!</p>
        <p>Best regards,<br>Sandy's Thrifts Team</p>
      `
    };

    await transporter.sendMail(mailOptions);
    return { success: true, message: 'Email sent successfully' };
  } catch (error) {
    console.error('Error sending email:', error);
    return { success: false, error: error.message };
  }
}

// Send customer thank you email after order placed
async function sendCustomerOrderEmail(order) {
  try {
    if (!order.customerEmail) return { success: false, error: 'No customer email' };
    
    const itemsList = order.items.map(item => 
      `- ${item.name} (${item.qty}x) @ $${item.price}`
    ).join('<br>');
    
    const totalAmount = order.items.reduce((sum, item) => sum + (item.price * item.qty), 0).toFixed(2);

    const mailOptions = {
      from: process.env.EMAIL_USER || 'your-email@gmail.com',
      to: order.customerEmail,
      subject: `Order Placed - Order ID: ${order.id}`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Order Received!</h2>
          <p>Hi ${order.customerName || 'Valued Customer'},</p>
          <p>Thank you for shopping at Sandy's Thrifts! We've received your order and will begin processing it right away.</p>
          
          <h3>Order Information:</h3>
          <p><strong>Order ID:</strong> ${order.id}</p>
          <p><strong>Email:</strong> ${order.customerEmail}</p>
          <p><strong>Shipping Address:</strong> ${order.shippingAddress}</p>
          
          <h3>Items Ordered:</h3>
          <div style="background: #f9f9f9; padding: 15px; border-radius: 4px;">
            ${itemsList}
          </div>
          
          <h3 style="border-top: 2px solid #e91e8c; padding-top: 15px;">
            <span>Total: $${totalAmount}</span>
          </h3>
          
          <p>You will receive a separate email confirmation from our admin team with tracking information once your order ships.</p>
          
          <p>If you have any questions about your order, please reply to this email or contact us.</p>
          
          <p>Thank you for your business!</p>
          <p>Best regards,<br><strong>Sandy's Thrifts Team</strong></p>
        </div>
      `
    };

    await transporter.sendMail(mailOptions);
    return { success: true, message: 'Customer email sent' };
  } catch (error) {
    console.error('Error sending customer email:', error);
    return { success: false, error: error.message };
  }
}

function normalizeCategorySlug(value) {
  return (value || '').toString().trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9\-]/g, '');
}

app.get('/api/products', (req, res) => {
  let products = readJSON(PRODUCTS_FILE);
  if (!products) return res.status(500).json({ error: 'Products not available' });
  const categoryQuery = normalizeCategorySlug(req.query.category || '');
  if (categoryQuery) {
    const essentialsSlugs = ['stocks', 'beanies', 'underwears'];
    products = products.filter(p => {
      const productCategory = normalizeCategorySlug(p.category);
      if (categoryQuery === 'essentials') {
        return essentialsSlugs.includes(productCategory);
      }
      return productCategory === categoryQuery;
    });
  }
  products = products.map(p => ({ currency: 'USD', ...p }));
  res.json(products);
});

app.post('/api/orders', (req, res) => {
  const { items, customer } = req.body;
  if (!items || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Invalid order' });
  }
  const orders = readJSON(ORDERS_FILE) || [];
  const order = {
    id: Date.now(),
    createdAt: new Date().toISOString(),
    status: 'pending',
    items: items,
    customerName: customer?.name || '',
    customerEmail: customer?.email || '',
    shippingAddress: customer?.address || '',
    phone: customer?.phone || '',
    emailSent: false
  };
  orders.push(order);
  try {
    writeJSON(ORDERS_FILE, orders);
    // If user is logged in, add order to their account
    if (req.session.userId) {
      const users = readJSON(USERS_FILE) || [];
      const userIndex = users.findIndex(u => u.id === req.session.userId);
      if (userIndex !== -1) {
        users[userIndex].orders.push(order);
        writeJSON(USERS_FILE, users);
      }
    }
    // Send customer order confirmation email
    sendCustomerOrderEmail(order).catch(err => console.error('Failed to send customer email:', err));
    res.json({ ok: true, orderId: order.id });
  } catch (e) {
    res.status(500).json({ error: 'Failed to save order' });
  }
});

// Admin setup info endpoint
app.get('/api/admin/setup-info', (req, res) => {
  const settings = readJSON(SETTINGS_FILE) || {};
  const isFirstSetup = !settings.adminPasswordHash || !settings.adminUsername;
  res.json({
    isFirstSetup,
    adminEmail: settings.adminEmail || null
  });
});

app.get('/api/admin/categories', requireAdmin, (req, res) => {
  const settings = readJSON(SETTINGS_FILE) || {};
  res.json(settings.categories || ['Essentials', 'Jerseys', 'T-Shirts', 'Tracksuits']);
});

app.post('/api/admin/categories', requireAdmin, (req, res) => {
  const { category } = req.body;
  if (!category || typeof category !== 'string' || !category.trim()) {
    return res.status(400).json({ error: 'Category is required' });
  }

  const settings = readJSON(SETTINGS_FILE) || {};
  settings.categories = settings.categories || ['Essentials', 'Jerseys', 'T-Shirts', 'Tracksuits'];
  const normalized = category.trim();
  const exists = settings.categories.some(cat => cat.toLowerCase() === normalized.toLowerCase());
  if (exists) {
    return res.status(409).json({ error: 'Category already exists' });
  }
  settings.categories.push(normalized);
  writeJSON(SETTINGS_FILE, settings);

  res.json({ ok: true, categories: settings.categories });
});

// Admin routes
app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin', 'login.html'));
});

app.post('/admin/login', async (req, res) => {
  const { username, password } = req.body;
  const settings = readJSON(SETTINGS_FILE) || {};
  const adminUsername = settings.adminUsername || 'admin';
  const adminEmail = settings.adminEmail || '';
  const adminPasswordHash = settings.adminPasswordHash;
  const identifier = (username || '').trim().toLowerCase();
  const isAdminIdentifier = identifier === adminUsername.toLowerCase() || identifier === adminEmail.toLowerCase();
  
  if (!adminPasswordHash) {
    // Fallback to plain text if not hashed yet
    if (isAdminIdentifier && password === (settings.adminPassword || 'admin')) {
      req.session.adminLoggedIn = true;
      res.redirect('/admin/dashboard');
    } else {
      res.status(401).send('Invalid credentials');
    }
  } else {
    // Use hashed password
    if (isAdminIdentifier && await bcrypt.compare(password, adminPasswordHash)) {
      req.session.adminLoggedIn = true;
      res.redirect('/admin/dashboard');
    } else {
      res.status(401).send('Invalid credentials');
    }
  }
});

app.use('/admin/dashboard', requireAdmin);
app.get('/admin/dashboard', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin', 'dashboard.html'));
});

app.use('/admin/products', requireAdmin);
app.get('/admin/products', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin', 'products.html'));
});

// Order management routes
app.use('/admin/orders', requireAdmin);
app.get('/admin/orders', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin', 'orders.html'));
});

app.get('/api/admin/orders', requireAdmin, (req, res) => {
  const orders = readJSON(ORDERS_FILE) || [];
  res.json(orders);
});

app.put('/api/admin/orders/:id', requireAdmin, (req, res) => {
  const orders = readJSON(ORDERS_FILE) || [];
  const id = parseInt(req.params.id);
  const index = orders.findIndex(o => o.id === id);
  if (index === -1) return res.status(404).json({ error: 'Order not found' });
  
  orders[index] = { ...orders[index], ...req.body };
  writeJSON(ORDERS_FILE, orders);
  res.json({ ok: true, order: orders[index] });
});

app.post('/api/admin/orders/:id/send-email', requireAdmin, async (req, res) => {
  const orders = readJSON(ORDERS_FILE) || [];
  const id = parseInt(req.params.id);
  const order = orders.find(o => o.id === id);
  
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (!order.customerEmail) return res.status(400).json({ error: 'No email address on file' });

  // Calculate estimated delivery date (3-5 business days)
  const deliveryDate = new Date();
  deliveryDate.setDate(deliveryDate.getDate() + 4); // 4 days from now
  const estimatedDeliveryDate = deliveryDate.toLocaleDateString('en-US', { 
    weekday: 'long', 
    year: 'numeric', 
    month: 'long', 
    day: 'numeric' 
  });

  const result = await sendOrderConfirmationEmail(order, estimatedDeliveryDate);
  
  if (result.success) {
    // Mark order as email sent
    order.emailSent = true;
    order.emailSentAt = new Date().toISOString();
    const idx = orders.findIndex(o => o.id === id);
    orders[idx] = order;
    writeJSON(ORDERS_FILE, orders);
  }

  res.json(result);
});

app.get('/api/admin/products', requireAdmin, (req, res) => {
  const products = readJSON(PRODUCTS_FILE) || [];
  res.json(products);
});

app.post('/api/admin/products', requireAdmin, (req, res) => {
  const products = readJSON(PRODUCTS_FILE) || [];
  const newProduct = req.body;
  // default currency USD if not provided
  newProduct.currency = newProduct.currency || 'USD';
  newProduct.discount = parseInt(newProduct.discount) || 0; // discount percentage 0-100
  newProduct.category = newProduct.category || 'Essentials';
  newProduct.section = newProduct.section || 'featured';
  newProduct.tags = Array.isArray(newProduct.tags)
    ? newProduct.tags.map(tag => tag.trim()).filter(Boolean)
    : (typeof newProduct.tags === 'string' ? newProduct.tags.split(',').map(tag => tag.trim()).filter(Boolean) : []);
  newProduct.videoUrl = newProduct.videoUrl || '';
  newProduct.id = Date.now().toString();
  products.push(newProduct);
  writeJSON(PRODUCTS_FILE, products);
  res.json({ ok: true, product: newProduct });
});

app.put('/api/admin/products/:id', requireAdmin, (req, res) => {
  const products = readJSON(PRODUCTS_FILE) || [];
  const id = req.params.id;
  const index = products.findIndex(p => p.id === id);
  if (index === -1) return res.status(404).json({ error: 'Product not found' });
  const updated = { ...products[index], ...req.body };
  // ensure currency field persists
  if (!updated.currency) updated.currency = 'USD';
  updated.discount = parseInt(updated.discount) || 0;
  updated.category = updated.category || products[index].category || 'Essentials';
  updated.section = updated.section || products[index].section || 'featured';
  updated.tags = Array.isArray(updated.tags)
    ? updated.tags.map(tag => tag.trim()).filter(Boolean)
    : (typeof updated.tags === 'string' ? updated.tags.split(',').map(tag => tag.trim()).filter(Boolean) : products[index].tags || []);
  updated.videoUrl = updated.videoUrl || products[index].videoUrl || '';
  products[index] = updated;
  writeJSON(PRODUCTS_FILE, products);
  res.json({ ok: true });
});

app.delete('/api/admin/products/:id', requireAdmin, (req, res) => {
  const products = readJSON(PRODUCTS_FILE) || [];
  const id = req.params.id;
  const filtered = products.filter(p => p.id !== id);
  if (filtered.length === products.length) return res.status(404).json({ error: 'Product not found' });
  writeJSON(PRODUCTS_FILE, filtered);
  res.json({ ok: true });
});

// User management routes
app.use('/admin/users', requireAdmin);
app.get('/admin/users', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin', 'users.html'));
});

app.get('/api/admin/users', requireAdmin, (req, res) => {
  const users = readJSON(USERS_FILE) || [];
  // Return user data without passwords
  const safeUsers = users.map(user => ({
    id: user.id,
    name: user.name,
    email: user.email,
    ordersCount: user.orders.length,
    createdAt: user.createdAt || 'N/A'
  }));
  res.json(safeUsers);
});

app.get('/api/admin/users/:id', requireAdmin, (req, res) => {
  const users = readJSON(USERS_FILE) || [];
  const user = users.find(u => u.id == req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  // Return user data without password
  const { password, ...safeUser } = user;
  res.json(safeUser);
});
app.use('/admin/settings', requireAdmin);
app.get('/admin/settings', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin', 'settings.html'));
});

app.get('/api/admin/settings', requireAdmin, (req, res) => {
  const settings = readJSON(SETTINGS_FILE) || {};
  // Don't send password to frontend for security
  const { adminPassword, adminPasswordHash, ...safeSettings } = settings;
  safeSettings.categories = safeSettings.categories || ['Essentials', 'Jerseys', 'T-Shirts', 'Tracksuits'];
  res.json(safeSettings);
});

app.post('/api/admin/settings/update', requireAdmin, (req, res) => {
  const settings = readJSON(SETTINGS_FILE) || {};
  const updates = req.body;
  
  // Only allow updating these fields
  if (updates.storeName) settings.storeName = updates.storeName;
  if (updates.storeTagline) settings.storeTagline = updates.storeTagline;
  if (updates.contactEmail) settings.contactEmail = updates.contactEmail;
  if (updates.contactPhone) settings.contactPhone = updates.contactPhone;
  if (updates.contactAddress) settings.contactAddress = updates.contactAddress;
  if (updates.contactInstagram) settings.contactInstagram = updates.contactInstagram;
  if (updates.contactFacebook) settings.contactFacebook = updates.contactFacebook;
  if (updates.openTime) settings.openTime = updates.openTime;
  if (updates.closeTime) settings.closeTime = updates.closeTime;
  if (typeof updates.temporaryClosed !== 'undefined') settings.temporaryClosed = updates.temporaryClosed;
  
  writeJSON(SETTINGS_FILE, settings);
  const { adminPassword, adminPasswordHash, ...safeSettings } = settings;
  res.json({ ok: true, settings: safeSettings });
});

app.post('/api/admin/update-hero-video', requireAdmin, upload.single('heroVideo'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No video file uploaded' });
  }

  const allowedTypes = ['video/mp4', 'video/webm', 'video/quicktime'];
  if (!allowedTypes.includes(req.file.mimetype)) {
    return res.status(400).json({ error: 'Unsupported format. Use MP4 or WebM.' });
  }

  try {
    const uploadResult = await uploadVideoToCloudinary(req.file.buffer, req.file.originalname);
    const videoUrl = uploadResult.secure_url;

    const settings = readJSON(SETTINGS_FILE) || {};
    settings.heroVideoUrl = videoUrl;
    writeJSON(SETTINGS_FILE, settings);

    await triggerCacheClearHook();

    res.json({ ok: true, heroVideoUrl: videoUrl });
  } catch (error) {
    console.error('Hero video upload failed:', error);
    res.status(500).json({ error: 'Failed to upload hero video', details: error.message });
  }
});

function uploadImageToCloudinary(buffer, filename) {
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream({
      resource_type: 'image',
      folder: 'snytrfs/products',
      public_id: `product_${Date.now()}`,
      overwrite: false,
      transformation: [
        { width: 800, height: 800, crop: 'limit' },
        { quality: 'auto' }
      ]
    }, (error, result) => {
      if (error) return reject(error);
      resolve(result);
    });

    const readable = Readable.from(buffer);
    readable.pipe(uploadStream);
  });
}

app.post('/api/admin/upload-product-image', requireAdmin, upload.single('productImage'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No image file uploaded' });
  }

  const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (!allowedTypes.includes(req.file.mimetype)) {
    return res.status(400).json({ error: 'Unsupported format. Use JPEG, PNG, or WebP.' });
  }

  try {
    const uploadResult = await uploadImageToCloudinary(req.file.buffer, req.file.originalname);
    const imageUrl = uploadResult.secure_url;

    res.json({ ok: true, imageUrl });
  } catch (error) {
    console.error('Product image upload failed:', error);
    res.status(500).json({ error: 'Failed to upload product image', details: error.message });
  }
});

app.post('/api/admin/upload-product-video', requireAdmin, upload.single('productVideo'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No video file uploaded' });
  }

  const allowedTypes = ['video/mp4', 'video/webm', 'video/quicktime'];
  if (!allowedTypes.includes(req.file.mimetype)) {
    return res.status(400).json({ error: 'Unsupported format. Use MP4 or WebM.' });
  }

  try {
    const uploadResult = await uploadVideoToCloudinary(req.file.buffer, req.file.originalname);
    const videoUrl = uploadResult.secure_url;
    res.json({ ok: true, videoUrl });
  } catch (error) {
    console.error('Product video upload failed:', error);
    res.status(500).json({ error: 'Failed to upload product video', details: error.message });
  }
});

app.post('/api/admin/settings/change-credentials', requireAdmin, async (req, res) => {
  const { currentPassword, newUsername, newPassword, newEmail } = req.body;
  const settings = readJSON(SETTINGS_FILE) || {};
  
  // Verify current password
  const adminPasswordHash = settings.adminPasswordHash;
  let isCurrentValid = false;
  if (adminPasswordHash) {
    isCurrentValid = await bcrypt.compare(currentPassword, adminPasswordHash);
  } else {
    // Fallback for plain text
    isCurrentValid = currentPassword === (settings.adminPassword || 'admin');
  }
  
  if (!isCurrentValid) {
    return res.status(401).json({ error: 'Current password is incorrect' });
  }
  
  if (!newUsername || !newPassword) {
    return res.status(400).json({ error: 'Username and password are required' });
  }
  
  // Validate email if provided
  if (newEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
    return res.status(400).json({ error: 'Invalid email format' });
  }
  
  // Hash new password
  const hashedPassword = await bcrypt.hash(newPassword, 10);
  
  settings.adminUsername = newUsername;
  settings.adminPasswordHash = hashedPassword;
  if (newEmail) settings.adminEmail = newEmail;
  // Remove old plain password if exists
  delete settings.adminPassword;
  
  writeJSON(SETTINGS_FILE, settings);
  
  res.json({ ok: true, message: 'Credentials updated successfully' });
});

// Admin Accounts Management
app.get('/admin/accounts', requireAdmin, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin', 'accounts.html'));
});

app.get('/api/admin/accounts', requireAdmin, (req, res) => {
  const settings = readJSON(SETTINGS_FILE) || {};
  res.json({
    adminUsername: settings.adminUsername,
    adminEmail: settings.adminEmail,
    createdAt: settings.createdAt
  });
});

app.post('/api/admin/accounts/change-password', requireAdmin, async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const settings = readJSON(SETTINGS_FILE) || {};
  
  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: 'Current and new passwords are required' });
  }
  
  // Verify current password
  const adminPasswordHash = settings.adminPasswordHash;
  let isCurrentValid = false;
  if (adminPasswordHash) {
    isCurrentValid = await bcrypt.compare(currentPassword, adminPasswordHash);
  } else {
    isCurrentValid = currentPassword === (settings.adminPassword || 'admin');
  }
  
  if (!isCurrentValid) {
    return res.status(401).json({ error: 'Current password is incorrect' });
  }
  
  if (newPassword.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }
  
  // Hash new password
  const hashedPassword = await bcrypt.hash(newPassword, 10);
  settings.adminPasswordHash = hashedPassword;
  delete settings.adminPassword;
  
  writeJSON(SETTINGS_FILE, settings);
  
  res.json({ ok: true, message: 'Password updated successfully. Please log in again.' });
});

app.get('/api/store-info', (req, res) => {
  const settings = readJSON(SETTINGS_FILE) || {};
  res.json({
    storeName: settings.storeName,
    storeTagline: settings.storeTagline,
    contactEmail: settings.contactEmail,
    contactPhone: settings.contactPhone,
    contactAddress: settings.contactAddress,
    contactInstagram: settings.contactInstagram,
    contactFacebook: settings.contactFacebook,
    openTime: settings.openTime,
    closeTime: settings.closeTime,
    temporaryClosed: settings.temporaryClosed,
    heroVideoUrl: settings.heroVideoUrl || null,
    categories: settings.categories || ['Essentials', 'Jerseys', 'T-Shirts', 'Tracksuits'],
    menuStructure: settings.menuStructure || [
      { label: 'Home', path: '/' },
      { label: 'Essentials', path: '/shop/essentials', children: ['Stocks', 'Beanies', 'Underwears'] },
      { label: 'Jerseys', path: '/shop/jerseys' },
      { label: 'T-Shirts', path: '/shop/t-shirts' },
      { label: 'Tracksuits', path: '/shop/tracksuits' },
      { label: 'Contact Us', path: '/contact' }
    ]
  });
});

// Google OAuth Routes
app.get('/auth/google', (req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID || 'YOUR_GOOGLE_CLIENT_ID';
  const redirectUri = `${req.protocol}://${req.get('host')}/auth/google/callback`;
  const scope = 'email profile';
  
  const googleAuthUrl = `https://accounts.google.com/o/oauth2/v2/auth?` +
    `client_id=${clientId}&` +
    `redirect_uri=${encodeURIComponent(redirectUri)}&` +
    `response_type=code&` +
    `scope=${encodeURIComponent(scope)}&` +
    `access_type=offline`;
  
  res.redirect(googleAuthUrl);
});

app.get('/auth/google/callback', (req, res) => {
  const { code, error } = req.query;
  
  if (error) {
    return res.redirect('/login?error=oauth_cancelled');
  }
  
  if (!code) {
    return res.redirect('/login?error=no_code');
  }
  
  // Store code in session for profile setup
  req.session.googleCode = code;
  res.redirect('/auth/setup-profile');
});

app.get('/auth/setup-profile', (req, res) => {
  if (!req.session.googleCode) {
    return res.redirect('/register');
  }
  
  res.sendFile(path.join(__dirname, 'public', 'auth', 'setup-profile.html'));
});

app.post('/auth/create-profile', async (req, res) => {
  const { username } = req.body;
  
  if (!username || username.length < 3) {
    return res.status(400).send('Username must be at least 3 characters');
  }
  
  // For MVP: Create a basic user with the username
  // In production, this would exchange the Google code for a token and get user info
  const users = readJSON(USERS_FILE) || [];
  
  if (users.find(u => u.name === username)) {
    return res.status(400).send('Username already taken');
  }
  
  const user = {
    id: Date.now(),
    name: username,
    email: `user_${Date.now()}@oauth.local`,
    password: 'oauth_user',
    orders: [],
    createdAt: new Date().toISOString()
  };
  
  users.push(user);
  writeJSON(USERS_FILE, users);
  req.session.userId = user.id;
  delete req.session.googleCode;
  
  res.redirect('/');
});

// User authentication routes
app.get('/register', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'register.html'));
});

app.post('/register', async (req, res) => {
  const { name, email, password } = req.body;
  const users = readJSON(USERS_FILE) || [];
  if (users.find(u => u.email === email)) {
    return res.status(400).send('Email already registered');
  }
  const hashedPassword = await bcrypt.hash(password, 10);
  const user = { id: Date.now(), name, email, password: hashedPassword, orders: [] };
  users.push(user);
  writeJSON(USERS_FILE, users);
  req.session.userId = user.id;
  res.redirect('/');
});

app.get('/login', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

app.get('/forgot-password', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'forgot-password.html'));
});

app.get('/reset-password', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'reset-password.html'));
});

app.post('/login', async (req, res) => {
  const { email, password } = req.body;
  const users = readJSON(USERS_FILE) || [];
  const user = users.find(u => u.email === email);
  if (!user || !(await bcrypt.compare(password, user.password))) {
    return res.status(401).send('Invalid credentials');
  }
  req.session.userId = user.id;
  res.redirect('/');
});

app.post('/api/forgot-password', async (req, res) => {
  const { email } = req.body;
  const users = readJSON(USERS_FILE) || [];
  const user = users.find(u => u.email === email);
  if (!user) {
    return res.json({ ok: true, message: 'If that email is registered, a reset link has been sent.' });
  }

  const resetToken = crypto.randomBytes(32).toString('hex');
  const resetTokenExpires = Date.now() + 3600000; // 1 hour
  user.resetToken = resetToken;
  user.resetTokenExpires = resetTokenExpires;
  writeJSON(USERS_FILE, users);

  const resetLink = `${req.protocol}://${req.get('host')}/reset-password?token=${resetToken}`;
  const mailOptions = {
    from: process.env.EMAIL_USER || 'no-reply@sandysthrifts.com',
    to: user.email,
    subject: 'Password Reset Request',
    html: `<p>Hello ${user.name || 'Customer'},</p>
           <p>We received a request to reset your password.</p>
           <p><a href="${resetLink}">Click here to reset your password</a></p>
           <p>This link will expire in one hour.</p>`
  };

  try {
    await transporter.sendMail(mailOptions);
    res.json({ ok: true, message: 'If that email is registered, a reset link has been sent.' });
  } catch (error) {
    console.error('Reset email error:', error);
    res.status(500).json({ error: 'Unable to send reset link. Please try again later.' });
  }
});

app.post('/api/reset-password', async (req, res) => {
  const { token, password } = req.body;
  if (!token || !password) {
    return res.status(400).json({ error: 'Invalid request.' });
  }

  const users = readJSON(USERS_FILE) || [];
  const user = users.find(u => u.resetToken === token && u.resetTokenExpires > Date.now());
  if (!user) {
    return res.status(400).json({ error: 'Reset token is invalid or has expired.' });
  }

  user.password = await bcrypt.hash(password, 10);
  delete user.resetToken;
  delete user.resetTokenExpires;
  writeJSON(USERS_FILE, users);

  res.json({ ok: true, message: 'Password successfully updated.' });
});

app.post('/api/user/delete', async (req, res) => {
  if (!req.session.userId) return res.status(401).json({ error: 'Not logged in' });
  const { password } = req.body;
  const users = readJSON(USERS_FILE) || [];
  const user = users.find(u => u.id === req.session.userId);
  if (!user) return res.status(404).json({ error: 'User not found' });

  if (!password || !(await bcrypt.compare(password, user.password))) {
    return res.status(401).json({ error: 'Password is incorrect' });
  }

  const remaining = users.filter(u => u.id !== req.session.userId);
  writeJSON(USERS_FILE, remaining);
  req.session.destroy(() => {});
  res.json({ ok: true });
});

app.post('/admin/logout', (req, res) => {
  req.session.adminLoggedIn = false;
  res.redirect('/admin');
});

app.post('/logout', (req, res) => {
  req.session.userId = null;
  res.redirect('/');
});

app.get('/account', (req, res) => {
  if (!req.session.userId) return res.redirect('/login');
  res.sendFile(path.join(__dirname, 'public', 'account.html'));
});

app.get('/api/user', (req, res) => {
  if (!req.session.userId) return res.status(401).json({ error: 'Not logged in' });
  const users = readJSON(USERS_FILE) || [];
  const user = users.find(u => u.id === req.session.userId);
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json({ name: user.name, email: user.email, orders: user.orders });
});

app.get('/api/session', (req, res) => {
  res.json({ loggedIn: !!req.session.userId });
});

// Paystack Payment Integration
app.post('/pay', async (req, res) => {
  try {
    const { email, amount, metadata } = req.body;
    
    const paystackResponse = await axios.post('https://api.paystack.co/transaction/initialize', {
      email,
      amount: amount * 100, // Paystack expects amount in kobo (multiply by 100)
      metadata,
      callback_url: `${req.protocol}://${req.get('host')}/payment-success`,
      cancel_url: `${req.protocol}://${req.get('host')}/`
    }, {
      headers: {
        'Authorization': `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
        'Content-Type': 'application/json'
      }
    });

    res.json({
      success: true,
      authorization_url: paystackResponse.data.data.authorization_url,
      reference: paystackResponse.data.data.reference
    });
  } catch (error) {
    console.error('Paystack initialization error:', error.response?.data || error.message);
    res.status(500).json({ success: false, error: 'Payment initialization failed' });
  }
});

app.post('/webhooks/paystack', async (req, res) => {
  try {
    // Validate Paystack signature
    const secret = process.env.PAYSTACK_SECRET_KEY;
    const signature = req.headers['x-paystack-signature'];
    const hash = crypto.createHmac('sha512', secret).update(JSON.stringify(req.body)).digest('hex');
    
    if (hash !== signature) {
      return res.status(401).json({ error: 'Invalid signature' });
    }

    const event = req.body;
    
    if (event.event === 'charge.success') {
      const { metadata, customer, amount } = event.data;
      
      // Extract order details from metadata
      const orderDetails = metadata;
      
      // Save order to system
      const orders = readJSON(ORDERS_FILE) || [];
      const order = {
        id: Date.now(),
        createdAt: new Date().toISOString(),
        status: 'paid',
        items: orderDetails.items,
        customerName: orderDetails.customerName,
        customerEmail: customer.email,
        shippingAddress: orderDetails.address || '',
        phone: orderDetails.phone || '',
        amount: amount / 100,
        paymentRef: event.data.reference,
        emailSent: false
      };
      orders.push(order);
      writeJSON(ORDERS_FILE, orders);
      
      // If user is logged in, add to their orders (though payment might be guest)
      // For now, assume guest
      
      // Send SMS notifications
      sendSMSNotification(customer.email, orderDetails, amount / 100);
      
      // Send Order Confirmation Email
      const deliveryDate = new Date();
      deliveryDate.setDate(deliveryDate.getDate() + 4); // 4 days from now
      const estimatedDeliveryDate = deliveryDate.toLocaleDateString('en-US', { 
        weekday: 'long', 
        year: 'numeric', 
        month: 'long', 
        day: 'numeric' 
      });
      await sendOrderConfirmationEmail(order, estimatedDeliveryDate);
      order.emailSent = true;
      order.emailSentAt = new Date().toISOString();
      // Update the order in the array
      const orderIndex = orders.findIndex(o => o.id === order.id);
      if (orderIndex !== -1) {
        orders[orderIndex] = order;
        writeJSON(ORDERS_FILE, orders);
      }
      
      console.log('Payment successful for:', orderDetails);
    }

    res.json({ status: 'success' });
  } catch (error) {
    console.error('Webhook error:', error);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

// SMS Notification using mNotify
async function sendSMSNotification(customerEmail, orderDetails, amount) {
  try {
    const merchantPhone = process.env.MERCHANT_PHONE; // Your phone number
    const customerPhone = orderDetails.phone || 'N/A'; // Assuming phone is in metadata
    
    const smsMessage = `New Order: ${orderDetails.productName} - ${orderDetails.size}. Total: GHS ${amount} paid by ${orderDetails.customerName}.`;
    
    // Send to merchant
    await axios.post('https://api.mnotify.com/api/sms/quick', {
      recipient: [merchantPhone],
      sender: 'SandyThrifts',
      message: smsMessage,
      is_schedule: false,
      schedule_date: ''
    }, {
      headers: {
        'Authorization': `Bearer ${process.env.MNOTIFY_API_KEY}`,
        'Content-Type': 'application/json'
      }
    });
    
    // Send to customer
    const customerMessage = `Thank you for your order! ${orderDetails.productName} - ${orderDetails.size}. Total: GHS ${amount}. We'll process your order soon.`;
    await axios.post('https://api.mnotify.com/api/sms/quick', {
      recipient: [customerPhone],
      sender: 'SandyThrifts',
      message: customerMessage,
      is_schedule: false,
      schedule_date: ''
    }, {
      headers: {
        'Authorization': `Bearer ${process.env.MNOTIFY_API_KEY}`,
        'Content-Type': 'application/json'
      }
    });
    
    console.log('SMS notifications sent');
  } catch (error) {
    console.error('SMS sending error:', error.response?.data || error.message);
  }
}

// Email Receipt using Resend
async function sendEmailReceipt(customerEmail, orderDetails, amount) {
  try {
    const emailHtml = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #e91e8c;">Payment Receipt - Sandy's Thrifts</h2>
        <p>Thank you for your purchase!</p>
        <div style="background: #f9f9f9; padding: 20px; border-radius: 8px;">
          <h3>Order Details:</h3>
          <p><strong>Product:</strong> ${orderDetails.productName}</p>
          <p><strong>Size:</strong> ${orderDetails.size}</p>
          <p><strong>Quantity:</strong> ${orderDetails.quantity}</p>
          <p><strong>Total Amount:</strong> GHS ${amount}</p>
          <p><strong>Customer:</strong> ${orderDetails.customerName}</p>
        </div>
        <p>If you have any questions, please contact us.</p>
        <p>Best regards,<br>Sandy's Thrifts Team</p>
      </div>
    `;

    await axios.post('https://api.resend.com/emails', {
      from: 'orders@sandythrifts.com',
      to: [customerEmail],
      subject: 'Payment Receipt - Sandys Thrifts',
      html: emailHtml
    }, {
      headers: {
        'Authorization': `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      }
    });
    
    console.log('Email receipt sent');
  } catch (error) {
    console.error('Email sending error:', error.response?.data || error.message);
  }
}

app.get('/category/:slug', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/contact', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/wishlist', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'wishlist.html'));
});

app.use(express.static(path.join(__dirname, 'public')));

// SPA fallback for client-side routes like /category/tracksuits
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running at http://localhost:${PORT}`));
