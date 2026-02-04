/**
 * Al-Aseel Phone Store Management System
 * Main Application Logic
 */

const App = (function() {
    let charts = {};
    let cart = [];
    let currentCustomerId = null;
    let currentMaintenanceId = null;

    // Toast notifications
    function showToast(message, type = 'success') {
        const toastContainer = document.querySelector('.toast-container');
        const toastId = 'toast-' + Date.now();
        
        const bgClass = {
            success: 'bg-success',
            danger: 'bg-danger',
            warning: 'bg-warning',
            info: 'bg-info'
        }[type] || 'bg-success';
        
        const icon = {
            success: 'fa-check-circle',
            danger: 'fa-times-circle',
            warning: 'fa-exclamation-circle',
            info: 'fa-info-circle'
        }[type] || 'fa-check-circle';
        
        const toastHTML = `
            <div id="${toastId}" class="toast" role="alert">
                <div class="toast-header ${bgClass} text-white">
                    <i class="fas ${icon} me-2"></i>
                    <strong class="me-auto">${type === 'success' ? 'نجاح' : 'خطأ'}</strong>
                    <button type="button" class="btn-close btn-close-white" data-bs-dismiss="toast"></button>
                </div>
                <div class="toast-body">${message}</div>
            </div>
        `;
        
        toastContainer.insertAdjacentHTML('beforeend', toastHTML);
        
        const toastElement = document.getElementById(toastId);
        const toast = new bootstrap.Toast(toastElement, { delay: 3000 });
        toast.show();
        
        toastElement.addEventListener('hidden.bs.toast', () => {
            toastElement.remove();
        });
    }

    // Format currency
    function formatCurrency(amount, currency = 'SAR') {
        const currencyUpper = (currency || 'SAR').toUpperCase();
        const currencyMap = {
            'SAR': { locale: 'ar-SA', currency: 'SAR', symbol: 'ر.س' },
            'YER': { locale: 'ar-SA', currency: 'YER', symbol: 'ر.ي' }
        };
        
        const config = currencyMap[currencyUpper] || currencyMap['SAR'];
        
        // For YER, we might want to show without decimals as it's commonly used
        const decimals = currencyUpper === 'YER' ? 0 : 2;
        
        return new Intl.NumberFormat(config.locale, {
            style: 'currency',
            currency: config.currency,
            minimumFractionDigits: decimals,
            maximumFractionDigits: decimals
        }).format(amount);
    }
    
    // Get currency symbol
    function getCurrencySymbol(currency = 'SAR') {
        return currency === 'YER' ? 'ر.ي' : 'ر.س';
    }

    // Format date
    function formatDate(dateString) {
        const date = new Date(dateString);
        return date.toLocaleDateString('ar-SA', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
        });
    }

    // Format date only
    function formatDateOnly(dateString) {
        const date = new Date(dateString);
        return date.toLocaleDateString('ar-SA', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        });
    }

    // Initialize app
    async function init() {
        try {
            // Initialize database with defaults
            await AppDB.initWithDefaults();
            
            // Initialize auth
            const isLoggedIn = await Auth.init();
            
            if (isLoggedIn) {
                showMainApp();
            } else {
                showLoginScreen();
            }
            
            // Setup event listeners
            setupEventListeners();
        } catch (error) {
            console.error('App initialization error:', error);
            showToast('حدث خطأ أثناء تهيئة التطبيق: ' + error.message, 'danger');
        }
    }

    // Show login screen
    function showLoginScreen() {
        document.getElementById('login-screen').style.display = 'flex';
        document.getElementById('app-container').style.display = 'none';
    }

    // Show main app
    function showMainApp() {
        document.getElementById('login-screen').style.display = 'none';
        document.getElementById('app-container').style.display = 'flex';
        
        const user = Auth.getCurrentUser();
        document.getElementById('current-user').textContent = user.username;
        document.getElementById('user-role').textContent = user.role === 'admin' ? 'مدير' : 'كاشير';
        
        // Show/hide admin features
        const adminElements = document.querySelectorAll('.admin-only');
        adminElements.forEach(el => {
            el.style.display = Auth.isAdmin() ? 'block' : 'none';
        });
        
        // Apply permission restrictions for non-admin users
        applyUserPermissions();
        
        // Load dashboard
        loadDashboard();
    }

    // Setup event listeners
    function setupEventListeners() {
        // Login form
        document.getElementById('login-form').addEventListener('submit', handleLogin);
        
        // Logout
        document.getElementById('logout-btn').addEventListener('click', (e) => {
            e.preventDefault();
            Auth.logout();
        });
        
        // Vertical tabs navigation
        document.querySelectorAll('.vertical-tabs .nav-link[data-page]').forEach(link => {
            link.addEventListener('click', (e) => {
                e.preventDefault();
                const page = e.currentTarget.dataset.page;
                navigateToPage(page);
            });
        });
        
        // Menu toggle functionality
        document.getElementById('sidebar-toggle').addEventListener('click', function() {
            const verticalTabs = document.getElementById('vertical-tabs');
            const mainContent = document.querySelector('.main-content');
            
            if (verticalTabs.style.display === 'none') {
                verticalTabs.style.display = 'flex';
                mainContent.style.marginRight = '80px';
            } else {
                verticalTabs.style.display = 'none';
                mainContent.style.marginRight = '0';
            }
        });
        
        // Fullscreen toggle
        document.getElementById('fullscreen-btn').addEventListener('click', toggleFullscreen);
        
        // POS search
        document.getElementById('pos-search').addEventListener('input', debounce(handlePOSSearch, 300));
        document.getElementById('pos-search').addEventListener('keypress', function(e) {
            if (e.key === 'Enter') {
                handlePOSSearch();
            }
        });
        
        // Handle USB barcode scanner input detection
        // USB scanners type fast and end with Enter key
        let barcodeTimeout;
        document.getElementById('pos-search').addEventListener('keyup', function(e) {
            if (e.key !== 'Enter') {
                clearTimeout(barcodeTimeout);
                barcodeTimeout = setTimeout(() => {
                    // If input is quick and followed by Enter, it was likely a barcode scan
                    handlePOSSearch();
                }, 100);
            }
        });
        
        // Inventory search
        document.getElementById('search-inventory').addEventListener('input', debounce(loadInventory, 300));
        document.getElementById('search-inventory').addEventListener('keypress', function(e) {
            if (e.key === 'Enter') {
                loadInventory();
            }
        });
        
        // Customer search
        document.getElementById('search-customer').addEventListener('input', debounce(loadCustomers, 300));
        document.getElementById('search-customer').addEventListener('keypress', function(e) {
            if (e.key === 'Enter') {
                loadCustomers();
            }
        });
        
        // Payment method change
        document.getElementById('payment-method').addEventListener('change', handlePaymentMethodChange);
        
        // Currency change
        document.getElementById('sale-currency').addEventListener('change', handleCurrencyChange);
        
        // Complete sale
        document.getElementById('complete-sale-btn').addEventListener('click', handleCompleteSale);
        
        // Clear cart
        document.getElementById('clear-cart-btn').addEventListener('click', clearCart);
        
        // Scan barcode
        document.getElementById('scan-barcode-btn').addEventListener('click', handleBarcodeScan);
        
        // Inventory search
        document.getElementById('search-inventory').addEventListener('input', debounce(loadInventory, 300));
        document.getElementById('filter-category').addEventListener('change', loadInventory);
        
        // Customer search
        document.getElementById('search-customer').addEventListener('input', debounce(loadCustomers, 300));
        
        // Report generation
        document.getElementById('generate-report-btn').addEventListener('click', generateReport);
        document.getElementById('print-report-btn').addEventListener('click', printReport);
        
        // Expense date filter
        document.getElementById('expense-date-filter').addEventListener('change', loadExpenses);
        document.getElementById('expense-category-filter').addEventListener('change', loadExpenses);
        
        // Export inventory button
        document.getElementById('export-inventory-btn').addEventListener('click', handleExportInventory);
        
        // Exchange payment method change - show/hide amount field
        document.getElementById('exchange-payment-method').addEventListener('change', function() {
            const method = this.value;
            const amountSection = document.getElementById('exchange-amount-section');
            if (method === 'no_change') {
                amountSection.style.display = 'none';
                document.getElementById('exchange-amount').value = '';
            } else {
                amountSection.style.display = 'block';
            }
        });
        
        // Return form submit
        document.getElementById('return-form').addEventListener('submit', handleReturn);
        
        // Exchange form submit
        document.getElementById('exchange-form').addEventListener('submit', handleExchange);
        
        // Scan return IMEI button
        document.getElementById('scan-return-imei-btn').addEventListener('click', handleScanReturnIMEI);
        
        // Backup and restore
        document.getElementById('backup-btn').addEventListener('click', handleBackup);
        document.getElementById('restore-btn').addEventListener('click', () => {
            document.getElementById('restore-file').click();
        });
        document.getElementById('restore-file').addEventListener('change', handleRestore);
        
        // Store settings
        document.getElementById('store-settings-form').addEventListener('submit', handleSaveSettings);
        
        // Form submissions
        setupForms();
    }

    // Handle login
    async function handleLogin(e) {
        e.preventDefault();
        
        const username = document.getElementById('username').value;
        const password = document.getElementById('password').value;
        const errorDiv = document.getElementById('login-error');
        
        errorDiv.style.display = 'none';
        
        const result = await Auth.login(username, password);
        
        if (result.success) {
            showMainApp();
        } else {
            errorDiv.textContent = result.message;
            errorDiv.style.display = 'block';
        }
    }

    // Navigate to page
    function navigateToPage(pageName) {
        // Update vertical tabs active state
        document.querySelectorAll('.vertical-tabs .nav-link').forEach(link => {
            link.classList.remove('active');
            if (link.dataset.page === pageName) {
                link.classList.add('active');
            }
        });
        
        // Show/hide pages
        document.querySelectorAll('.page').forEach(page => {
            page.classList.remove('active');
        });
        document.getElementById(`${pageName}-page`).classList.add('active');
        
        // Update page title
        const titles = {
            dashboard: 'الرئيسية',
            inventory: 'المخزون',
            pos: 'نظام البيع',
            credit: 'الديون',
            maintenance: 'الصيانة',
            returns: 'المرتجعات',
            expenses: 'المصاريف',
            reports: 'التقارير',
            settings: 'الإعدادات'
        };
        document.getElementById('page-title').textContent = titles[pageName] || pageName;
        
        // Load page data
        switch (pageName) {
            case 'dashboard':
                loadDashboard();
                break;
            case 'inventory':
                loadInventory();
                break;
            case 'pos':
                loadPOS();
                break;
            case 'credit':
                loadCustomers();
                break;
            case 'maintenance':
                loadMaintenance();
                break;
            case 'returns':
                loadReturns();
                break;
            case 'expenses':
                loadExpenses();
                break;
            case 'reports':
                loadReports();
                break;
            case 'settings':
                loadSettings();
                break;
        }
    }

    // Toggle fullscreen
    function toggleFullscreen() {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen();
        } else {
            document.exitFullscreen();
        }
    }

    // Debounce function
    function debounce(func, wait) {
        let timeout;
        return function(...args) {
            clearTimeout(timeout);
            timeout = setTimeout(() => func.apply(this, args), wait);
        };
    }

    // Load dashboard
    async function loadDashboard() {
        try {
            // Get stats
            const totalProducts = await AppDB.count('products');
            const today = new Date().toISOString().split('T')[0];
            const todaySales = await AppDB.getByDateRange('sales', 'created_at', today, today + 'T23:59:59');
            
            // Calculate sales by currency
            let todaySalesSAR = 0;
            let todaySalesYER = 0;
            todaySales.forEach(sale => {
                const saleCurrency = (sale.currency || 'SAR').toUpperCase();
                if (saleCurrency === 'YER') {
                    todaySalesYER += sale.total || 0;
                } else {
                    todaySalesSAR += sale.total || 0;
                }
            });
            
            const customers = await AppDB.getAll('customers');
            
            // Calculate debts by currency based on customer's stored currency
            let totalDebtsSAR = 0;
            let totalDebtsYER = 0;
            
            // Use customer's stored currency for debt calculation
            
            customers.forEach(customer => {
                if (customer.balance && customer.balance > 0) {
                    // Use the customer's stored currency for more accurate debt calculation
                    const customerCurrency = (customer.currency || 'SAR').toUpperCase();
                    if (customerCurrency === 'YER') {
                        totalDebtsYER += customer.balance;
                    } else {
                        totalDebtsSAR += customer.balance;
                    }
                }
            });
            
            const pendingMaintenance = (await AppDB.getAll('maintenance'))
                .filter(m => m.status === 'pending').length;
            
            // Update UI
            document.getElementById('total-products').textContent = totalProducts;
            
            // Show today's sales in both currencies
            let salesText = '';
            if (todaySalesSAR > 0) {
                salesText += `${todaySalesSAR.toFixed(2)} ر.س`;
            }
            if (todaySalesYER > 0) {
                if (salesText) salesText += ' / ';
                salesText += `${todaySalesYER.toFixed(0)} ر.ي`;
            }
            if (!salesText) {
                salesText = '0 ر.س';
            }
            document.getElementById('today-sales').textContent = salesText;
            
            // Show total debts in both currencies
            let debtsText = '';
            if (totalDebtsSAR > 0) {
                debtsText += `${totalDebtsSAR.toFixed(2)} ر.س`;
            }
            if (totalDebtsYER > 0) {
                if (debtsText) debtsText += ' / ';
                debtsText += `${totalDebtsYER.toFixed(0)} ر.ي`;
            }
            if (!debtsText) {
                debtsText = '0 ر.س';
            }
            document.getElementById('total-debts').textContent = debtsText;
            
            document.getElementById('pending-maintenance').textContent = pendingMaintenance;
            
            // Load chart
            loadDailySalesChart();
            
            // Load low stock alerts
            loadLowStockAlerts();
        } catch (error) {
            console.error('Dashboard load error:', error);
        }
    }

    // Load daily sales chart
    async function loadDailySalesChart() {
        const ctx = document.getElementById('daily-sales-chart');
        if (!ctx) return;
        
        // Get last 7 days data
        const labels = [];
        const data = [];
        
        for (let i = 6; i >= 0; i--) {
            const date = new Date();
            date.setDate(date.getDate() - i);
            const dateStr = date.toISOString().split('T')[0];
            
            labels.push(date.toLocaleDateString('ar-SA', { weekday: 'short' }));
            
            const daySales = await AppDB.getByDateRange('sales', 'created_at', dateStr, dateStr + 'T23:59:59');
            data.push(daySales.reduce((sum, s) => sum + s.total, 0));
        }
        
        if (charts.dailySales) {
            charts.dailySales.destroy();
        }
        
        charts.dailySales = new Chart(ctx, {
            type: 'bar',
            data: {
                labels,
                datasets: [{
                    label: 'المبيعات',
                    data,
                    backgroundColor: 'rgba(26, 54, 93, 0.8)',
                    borderColor: '#1a365d',
                    borderWidth: 1
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    y: {
                        beginAtZero: true,
                        ticks: {
                            callback: value => formatCurrency(value)
                        }
                    }
                },
                plugins: {
                    legend: {
                        display: false
                    }
                }
            }
        });
    }

    // Load low stock alerts
    async function loadLowStockAlerts() {
        try {
            const minStock = parseInt(await AppDB.getSetting('min_stock_alert')) || 5;
            const products = await AppDB.getAll('products');
            const lowStock = products.filter(p => p.quantity <= minStock);
            
            const alertsList = document.getElementById('low-stock-alerts');
            alertsList.innerHTML = '';
            
            if (lowStock.length === 0) {
                alertsList.innerHTML = '<li class="list-group-item text-center text-muted">لا توجد تنبيهات</li>';
                return;
            }
            
            lowStock.slice(0, 5).forEach(product => {
                const li = document.createElement('li');
                li.className = 'list-group-item';
                li.innerHTML = `
                    <span>${product.name}</span>
                    <span class="badge ${product.quantity <= 2 ? 'bg-danger' : 'bg-warning'}">${product.quantity} قطعة</span>
                `;
                alertsList.appendChild(li);
            });
        } catch (error) {
            console.error('Load alerts error:', error);
        }
    }

    // Load inventory
    async function loadInventory() {
        try {
            const search = document.getElementById('search-inventory').value.toLowerCase();
            const category = document.getElementById('filter-category').value;
            
            // Always fetch fresh data from database
            let products = await AppDB.getAll('products');
            
            // Apply filters
            if (search) {
                products = products.filter(p => 
                    p.name.toLowerCase().includes(search) || 
                    p.imei.toLowerCase().includes(search)
                );
            }
            
            if (category) {
                products = products.filter(p => p.category === category);
            }
            
            const tbody = document.querySelector('#inventory-table tbody');
            tbody.innerHTML = '';
            
            if (products.length === 0) {
                tbody.innerHTML = '<tr><td colspan="8" class="text-center">لا توجد منتجات</td></tr>';
                return;
            }
            
            const categoryNames = {
                phones: 'جهاز',
                accessories: 'إكسسوار',
                spare_parts: 'قطعة غيار'
            };
            
            const isAdmin = Auth.isAdmin();
            
            products.forEach(product => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${product.name}</td>
                    <td>${categoryNames[product.category] || product.category}</td>
                    <td>${product.imei}</td>
                    <td>
                        <span class="${product.quantity <= 5 ? 'text-danger' : ''}">${product.quantity}</span>
                    </td>
                    <td>${formatCurrency(product.cost_price)}</td>
                    <td>${formatCurrency(product.sell_price_sar || 0)} <small class="text-muted">(س)</small></td>
                    <td>${formatCurrency(product.sell_price_yer || 0, 'YER')} <small class="text-muted">(ي)</small></td>
                    <td>
                        ${isAdmin ? `
                        <button class="btn btn-sm btn-primary" onclick="App.editProduct(${product.id})">
                            <i class="fas fa-edit"></i>
                        </button>
                        <button class="btn btn-sm btn-danger" onclick="App.deleteProduct(${product.id})">
                            <i class="fas fa-trash"></i>
                        </button>
                        ` : '-'}
                    </td>
                `;
                tbody.appendChild(tr);
            });
        } catch (error) {
            console.error('Load inventory error:', error);
            showToast('حدث خطأ أثناء تحميل المخزون', 'danger');
        }
    }

    // Load POS
    async function loadPOS() {
        try {
            // Always fetch fresh data from database
            document.getElementById('pos-search').value = '';
            
            const category = document.getElementById('pos-category-filter').value;
            let products = await AppDB.getAll('products');
            
            if (category) {
                products = products.filter(p => p.category === category);
            }
            
            // Filter products with stock > 0 (only show available products)
            products = products.filter(p => p.quantity > 0);
            
            const grid = document.getElementById('pos-products-grid');
            grid.innerHTML = '';
            
            if (products.length === 0) {
                grid.innerHTML = '<div class="col-12 text-center text-muted">لا توجد منتجات متاحة</div>';
                return;
            }
            
            products.forEach(product => {
                const card = document.createElement('div');
                card.className = 'pos-product-card';
                card.innerHTML = `
                    <div class="product-name">${product.name}</div>
                    <div class="product-price" id="pos-price-${product.id}">${formatCurrency(product.sell_price_sar || 0)} / ${formatCurrency(product.sell_price_yer || 0, 'YER')}</div>
                    <div class="product-stock ${product.quantity <= 5 ? 'text-danger' : ''}">المخزون: ${product.quantity}</div>
                `;
                card.addEventListener('click', () => addToCart(product));
                grid.appendChild(card);
            });
        } catch (error) {
            console.error('Load POS error:', error);
        }
    }

    // Handle POS search
    async function handlePOSSearch() {
        const search = document.getElementById('pos-search').value.toLowerCase();
        
        if (!search) {
            loadPOS();
            return;
        }
        
        try {
            const products = await AppDB.getAll('products');
            const filtered = products.filter(p => 
                (p.name.toLowerCase().includes(search) || 
                 p.imei.toLowerCase().includes(search)) &&
                p.quantity > 0
            );
            
            const grid = document.getElementById('pos-products-grid');
            grid.innerHTML = '';
            
            if (filtered.length === 0) {
                grid.innerHTML = '<div class="col-12 text-center text-muted">لا توجد نتائج</div>';
                return;
            }
            
            filtered.forEach(product => {
                const card = document.createElement('div');
                card.className = 'pos-product-card';
                card.innerHTML = `
                    <div class="product-name">${product.name}</div>
                    <div class="product-price">${formatCurrency(product.sell_price_sar || 0)} / ${formatCurrency(product.sell_price_yer || 0, 'YER')}</div>
                    <div class="product-stock">المخزون: ${product.quantity}</div>
                `;
                card.addEventListener('click', () => addToCart(product));
                grid.appendChild(card);
            });
        } catch (error) {
            console.error('POS search error:', error);
        }
    }

    // Add to cart
    function addToCart(product) {
        return new Promise(async (resolve) => {
            // Get fresh product data from database to ensure accurate quantity
            const freshProduct = await AppDB.getById('products', product.id);
            
            if (!freshProduct) {
                showToast('المنتج غير موجود', 'warning');
                return;
            }
            
            // Get selected currency and price
            const currency = document.getElementById('sale-currency').value;
            const price = currency === 'yer' ? (freshProduct.sell_price_yer || 0) : (freshProduct.sell_price_sar || 0);
            
            const existingItem = cart.find(item => item.id === product.id && item.currency === currency);
            
            if (existingItem) {
                if (existingItem.quantity >= freshProduct.quantity) {
                    showToast('لا يوجد مخزون كافٍ', 'warning');
                    return;
                }
                existingItem.quantity++;
            } else {
                if (freshProduct.quantity <= 0) {
                    showToast('المنتج غير متوفر في المخزون', 'warning');
                    return;
                }
                cart.push({
                    id: freshProduct.id,
                    name: freshProduct.name,
                    imei: freshProduct.imei,
                    price: price,
                    currency: currency,
                    quantity: 1,
                    maxQuantity: freshProduct.quantity
                });
            }
            
            renderCart();
        });
    }

    // Remove from cart
    function removeFromCart(productId) {
        cart = cart.filter(item => item.id !== productId);
        renderCart();
    }

    // Update cart quantity
    async function updateCartQuantity(productId, change) {
        const item = cart.find(i => i.id === productId);
        if (!item) return;
        
        // Get fresh product data from database
        const freshProduct = await AppDB.getById('products', productId);
        if (!freshProduct) {
            showToast('المنتج غير موجود', 'danger');
            cart = cart.filter(i => i.id !== productId);
            renderCart();
            return;
        }
        
        // Calculate the actual available quantity (not including what's already in cart)
        const availableQuantity = freshProduct.quantity - cart.reduce((sum, i) => {
            if (i.id === productId) return sum + i.quantity;
            return sum;
        }, 0);
        
        if (change > 0 && item.quantity >= availableQuantity) {
            showToast('لا يوجد مخزون كافٍ', 'warning');
            return;
        }
        
        item.quantity += change;
        
        if (item.quantity <= 0) {
            removeFromCart(productId);
        } else if (item.quantity > item.maxQuantity) {
            showToast('لا يوجد مخزون كافٍ', 'warning');
            item.quantity = item.maxQuantity;
        }
        
        renderCart();
    }

    // Render cart
    function renderCart() {
        const container = document.getElementById('cart-items');
        container.innerHTML = '';
        
        if (cart.length === 0) {
            container.innerHTML = '<div class="text-center text-muted py-3">السلة فارغة</div>';
            updateCartTotals();
            return;
        }
        
        const currency = document.getElementById('sale-currency').value;
        
        cart.forEach(item => {
            const div = document.createElement('div');
            div.className = 'cart-item';
            div.innerHTML = `
                <div class="cart-item-info">
                    <div class="cart-item-name">${item.name}</div>
                    <div class="cart-item-price">${formatCurrency(item.price, item.currency || currency)}</div>
                </div>
                <div class="cart-item-qty">
                    <button onclick="App.updateCartQuantity(${item.id}, -1)">-</button>
                    <span>${item.quantity}</span>
                    <button onclick="App.updateCartQuantity(${item.id}, 1)">+</button>
                </div>
                <div class="cart-item-remove" onclick="App.removeFromCart(${item.id})">
                    <i class="fas fa-times"></i>
                </div>
            `;
            container.appendChild(div);
        });
        
        updateCartTotals();
    }

    // Update cart totals
    async function updateCartTotals() {
        const currency = document.getElementById('sale-currency').value;
        const subtotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
        const taxRate = parseFloat(await AppDB.getSetting('tax_rate') || '0');
        const tax = subtotal * (taxRate / 100);
        const total = subtotal + tax;
        
        document.getElementById('cart-total').textContent = formatCurrency(subtotal, currency);
        document.getElementById('cart-tax').textContent = formatCurrency(tax, currency);
        document.getElementById('cart-final-total').textContent = formatCurrency(total, currency);
    }

    // Clear cart
    function clearCart() {
        cart = [];
        currentCustomerId = null;
        renderCart();
    }

    // Handle payment method change
    function handlePaymentMethodChange() {
        const method = this.value;
        const customerSection = document.getElementById('customer-info-section');
        
        if (method === 'credit') {
            customerSection.style.display = 'block';
        } else {
            customerSection.style.display = 'none';
            currentCustomerId = null;
            document.getElementById('customer-name').value = '';
            document.getElementById('customer-phone').value = '';
        }
    }
    
    // Handle currency change
    async function handleCurrencyChange() {
        const newCurrency = document.getElementById('sale-currency').value;
        
        // Update all cart items with new currency prices
        for (const item of cart) {
            const freshProduct = await AppDB.getById('products', item.id);
            if (freshProduct) {
                const newPrice = newCurrency === 'yer' ? (freshProduct.sell_price_yer || 0) : (freshProduct.sell_price_sar || 0);
                item.price = newPrice;
                item.currency = newCurrency;
            }
        }
        
        renderCart();
    }

    // Handle complete sale
    async function handleCompleteSale() {
        if (cart.length === 0) {
            showToast('السلة فارغة', 'warning');
            return;
        }
        
        const paymentMethod = document.getElementById('payment-method').value;
        
        if (paymentMethod === 'credit') {
            const customerPhone = document.getElementById('customer-phone').value;
            if (!customerPhone) {
                showToast('يرجى إدخال رقم جوال العميل', 'warning');
                return;
            }
            
            // Find or create customer
            let customer = (await AppDB.queryAll('customers', 'phone', customerPhone))[0];
            
            if (!customer) {
                const customerName = document.getElementById('customer-name').value || 'عميل نقدي';
                const result = await AppDB.add('customers', {
                    name: customerName,
                    phone: customerPhone,
                    address: '',
                    total_purchases: 0,
                    total_paid: 0,
                    balance: 0
                });
                customer = await AppDB.getById('customers', result);
            }
            
            if (!customer) {
                showToast('حدث خطأ في إنشاء العميل', 'danger');
                return;
            }
            
            currentCustomerId = customer.id;
        }
        
        // Calculate totals
        const currency = document.getElementById('sale-currency').value;
        const subtotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
        const taxRate = parseFloat(await AppDB.getSetting('tax_rate')) || 0;
        const tax = subtotal * (taxRate / 100);
        const total = subtotal + tax;
        
        // Show confirmation dialog
        const confirmed = confirm(`هل أنت متأكد من إتمام البيع بقيمة ${formatCurrency(total, currency)}؟\n\nسيتم:\n1. خصم المنتجات من المخزون\n2. إضافة البيع للسجلات\n${paymentMethod === 'credit' ? '3. إضافة المبلغ لديون العميل' : ''}`);
        
        if (!confirmed) {
            return;
        }
        
        try {
            const invoiceNumber = await AppDB.generateInvoiceNumber();
            
            let paidAmount = 0;
            let remainingAmount = 0;
            
            if (paymentMethod === 'cash' || paymentMethod === 'card') {
                paidAmount = total;
            } else {
                paidAmount = 0;
                remainingAmount = total;
            }
            
            // Create sale record
            const customerName = document.getElementById('customer-name').value || '';
            const customerPhone = document.getElementById('customer-phone').value || '';
            
            const sale = await AppDB.add('sales', {
                invoice_number: invoiceNumber,
                customer_id: currentCustomerId,
                customer_name: customerName,
                customer_phone: customerPhone,
                payment_method: paymentMethod,
                currency: currency,
                subtotal,
                tax,
                total,
                paid_amount: paidAmount,
                remaining_amount: remainingAmount,
                items: JSON.stringify(cart),
                user_id: Auth.getCurrentUser()?.id
            });
            
            // Update customer balance if credit
            if (paymentMethod === 'credit' && currentCustomerId) {
                const customer = await AppDB.getById('customers', currentCustomerId);
                // Ensure we're using the correct currency for the customer balance
                // If customer has existing balance in different currency, show warning
                const customerCurrency = customer.currency || 'SAR';
                if (customerCurrency !== currency && customer.balance > 0) {
                    showToast(`تحذير: العميل لديه رصيد بعملة مختلفة (${customerCurrency === 'YER' ? 'ريال يمني' : 'ريال سعودي'})`, 'warning');
                }

                await AppDB.update('customers', currentCustomerId, {
                    total_purchases: (customer.total_purchases || 0) + total,
                    balance: (customer.balance || 0) + remainingAmount,
                    currency: currency, // Update customer's currency to match the sale
                    updated_at: new Date().toISOString()
                });
            }
            
            // Update product quantities - هذه الخطوة تحدث فقط بعد تأكيد البيع
            for (const item of cart) {
                const product = await AppDB.getById('products', item.id);
                if (product) {
                    // Preserve all existing product data and only update quantity
                    await AppDB.update('products', item.id, {
                        name: product.name,
                        category: product.category,
                        imei: product.imei,
                        quantity: Math.max(0, product.quantity - item.quantity),
                        cost_price: product.cost_price,
                        sell_price_sar: product.sell_price_sar,
                        sell_price_yer: product.sell_price_yer,
                        notes: product.notes
                    });
                }
            }
            
            // Show receipt
            await showReceipt(invoiceNumber, cart, subtotal, tax, total, paymentMethod, customerName, currency);
            
            // Clear cart
            clearCart();
            showToast('تم إتمام البيع بنجاح');
            
            // Refresh POS products and inventory
            loadPOS();
            loadInventory();
        } catch (error) {
            console.error('Complete sale error:', error);
            showToast('حدث خطأ أثناء إتمام البيع', 'danger');
        }
    }

    // Show receipt
    async function showReceipt(invoiceNumber, items, subtotal, tax, total, paymentMethod, customerName, currency = 'SAR') {
        const storeName = await AppDB.getSetting('store_name') || 'الاصيل فون';
        const storeAddress = await AppDB.getSetting('store_address') || '';
        const storePhone = await AppDB.getSetting('store_phone') || '';
        
        // Phone numbers for customer contact
        const phoneNumbers = 'للتواصل: 776314314 - 733733413';
        
        // Currency display - handle both uppercase and lowercase
        const currencyUpper = currency.toUpperCase();
        const currencyLabel = currencyUpper === 'YER' ? 'ريال يمني' : 'ريال سعودي';
        const currencySymbol = currencyUpper === 'YER' ? 'ر.ي' : 'ر.س';
        
        const receiptHTML = `
            <div class="receipt-header">
                <h3>${storeName}</h3>
                ${storeAddress ? `<p>${storeAddress}</p>` : ''}
                ${storePhone || phoneNumbers ? `<p>${phoneNumbers}</p>` : ''}
                <p>فاتورة رقم: ${invoiceNumber}</p>
                <p>التاريخ: ${formatDate(new Date().toISOString())}</p>
                ${customerName ? `<p>العميل: ${customerName}</p>` : ''}
                <p>العملة: ${currencyLabel}</p>
            </div>
            <div class="receipt-items">
                <div style="display: flex; justify-content: space-between; font-weight: bold; border-bottom: 1px dashed #333; padding-bottom: 5px;">
                    <span>الصنف</span>
                    <span>السعر</span>
                </div>
                ${items.map(item => `
                    <div class="receipt-item">
                        <span>${item.name} x${item.quantity}</span>
                        <span>${formatCurrency(item.price * item.quantity, currency)}</span>
                    </div>
                `).join('')}
            </div>
            <div class="receipt-totals">
                <div class="d-flex justify-content-between">
                    <span>المجموع:</span>
                    <span>${formatCurrency(subtotal, currency)}</span>
                </div>
                ${tax > 0 ? `
                <div class="d-flex justify-content-between">
                    <span>الضريبة:</span>
                    <span>${formatCurrency(tax, currency)}</span>
                </div>
                ` : ''}
                <div class="d-flex justify-content-between fw-bold" style="font-size: 16px; border-top: 1px dashed #333; padding-top: 10px;">
                    <span>الإجمالي:</span>
                    <span>${formatCurrency(total, currency)}</span>
                </div>
                <div class="d-flex justify-content-between">
                    <span>طريقة الدفع:</span>
                    <span>${paymentMethod === 'cash' ? 'نقدي' : paymentMethod === 'card' ? 'بطاقة' : 'آجل'}</span>
                </div>
            </div>
            <div class="receipt-footer">
                <p>شكراً لتسوقكم معنا</p>
                <p style="background-color: #f8f9fa; padding: 8px; border-radius: 4px; margin-top: 10px;">
                    <strong>الضمان:</strong> يومان من تاريخ الشراء<br>
                    <span style="font-size: 12px; color: #666;">* المنتجات القابلة للاستبدال فقط - لا يتم استرجاع المنتجات بعد إتمام البيع</span>
                </p>
                <p style="font-weight: bold; margin-top: 10px;">${phoneNumbers}</p>
            </div>
        `;
        
        document.getElementById('receipt-content').innerHTML = receiptHTML;
        
        const modal = new bootstrap.Modal(document.getElementById('receipt-modal'));
        modal.show();
    }

    // Print receipt
    function printReceipt() {
        const receiptContent = document.getElementById('receipt-content').innerHTML;
        const printWindow = window.open('', '_blank');
        printWindow.document.write(`
            <!DOCTYPE html>
            <html>
            <head>
                <title>فاتورة</title>
                <style>
                    body { font-family: Arial, sans-serif; direction: rtl; padding: 20px; }
                    .receipt { max-width: 300px; margin: 0 auto; }
                </style>
            </head>
            <body>
                <div class="receipt">${receiptContent}</div>
                <script>
                    window.onload = function() {
                        window.print();
                        window.close();
                    }
                </script>
            </body>
            </html>
        `);
        printWindow.document.close();
    }

    // Handle barcode scan
    async function handleBarcodeScan() {
        try {
            if (typeof cordova !== 'undefined' && cordova.plugins && cordova.plugins.barcodeScanner) {
                cordova.plugins.barcodeScanner.scan(
                    async function(result) {
                        const barcode = result.text;
                        document.getElementById('pos-search').value = barcode;
                        await handlePOSSearch();
                    },
                    function(error) {
                        showToast('فشل قراءة الباركود', 'warning');
                    }
                );
            } else {
                // Fallback for browser testing
                const barcode = prompt('أدخل رقم الباركود أو IMEI:');
                if (barcode) {
                    document.getElementById('pos-search').value = barcode;
                    await handlePOSSearch();
                }
            }
        } catch (error) {
            console.error('Barcode scan error:', error);
            showToast('حدث خطأ أثناء قراءة الباركود', 'danger');
        }
    }

    // Load customers
    async function loadCustomers() {
        try {
            const search = document.getElementById('search-customer').value.toLowerCase();
            let customers = await AppDB.getAll('customers');
            
            // Get all sales to determine customer currency
            const allSales = await AppDB.getAll('sales');
            
            if (search) {
                customers = customers.filter(c => 
                    c.name.toLowerCase().includes(search) || 
                    c.phone.includes(search)
                );
            }
            
            // Sort by balance (highest first)
            customers.sort((a, b) => b.balance - a.balance);
            
            const tbody = document.querySelector('#customers-table tbody');
            tbody.innerHTML = '';
            
            if (customers.length === 0) {
                tbody.innerHTML = '<tr><td colspan="7" class="text-center">لا توجد عملاء</td></tr>';
                return;
            }
            
            customers.forEach(customer => {
                // Determine currency from customer's last purchase
                let customerCurrency = 'SAR';
                if (customer.balance > 0) {
                    const customerSales = allSales.filter(s => s.customer_id === customer.id);
                    if (customerSales.length > 0) {
                        const lastSale = customerSales.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0];
                        customerCurrency = (lastSale.currency || 'SAR').toUpperCase();
                    }
                }
                
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${customer.name}</td>
                    <td>${customer.phone}</td>
                    <td>${formatCurrency(customer.total_purchases, customerCurrency)}</td>
                    <td>${formatCurrency(customer.total_paid, customerCurrency)}</td>
                    <td class="${customer.balance > 0 ? 'text-danger fw-bold' : 'text-success'}">${formatCurrency(customer.balance, customerCurrency)} <small class="text-muted">(${customerCurrency === 'YER' ? 'ي' : 'س'})</small></td>
                    <td>${customer.updated_at ? formatDateOnly(customer.updated_at) : '-'}</td>
                    <td>
                        <button class="btn btn-sm btn-primary" onclick="App.viewCustomerDetails(${customer.id})">
                            <i class="fas fa-eye"></i>
                        </button>
                        ${customer.balance > 0 ? `
                        <button class="btn btn-sm btn-success" onclick="App.showPaymentModal(${customer.id})">
                            <i class="fas fa-hand-holding-usd"></i>
                        </button>
                        ` : ''}
                    </td>
                `;
                tbody.appendChild(tr);
            });
        } catch (error) {
            console.error('Load customers error:', error);
            showToast('حدث خطأ أثناء تحميل العملاء', 'danger');
        }
    }

    // View customer details
    async function viewCustomerDetails(customerId) {
        try {
            const customer = await AppDB.getById('customers', customerId);
            if (!customer) return;
            
            // Determine currency from customer's last purchase
            let customerCurrency = 'SAR';
            if (customer.balance > 0) {
                const sales = await AppDB.queryAll('sales', 'customer_id', customerId);
                if (sales.length > 0) {
                    const lastSale = sales.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0];
                    customerCurrency = (lastSale.currency || 'SAR').toUpperCase();
                }
            }
            
            document.getElementById('customer-detail-name').textContent = customer.name;
            document.getElementById('customer-detail-phone').textContent = customer.phone;
            document.getElementById('customer-detail-balance').textContent = formatCurrency(customer.balance, customerCurrency) + ' (' + (customerCurrency === 'YER' ? 'ريال يمني' : 'ريال سعودي') + ')';
            
            // Load purchases
            const sales = await AppDB.queryAll('sales', 'customer_id', customerId);
            const purchasesBody = document.getElementById('customer-purchases-body');
            purchasesBody.innerHTML = '';
            
            sales.forEach(sale => {
                const currency = (sale.currency || 'SAR').toUpperCase();
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${formatDateOnly(sale.created_at)}</td>
                    <td>${JSON.parse(sale.items).map(i => i.name).join(', ')}</td>
                    <td>${formatCurrency(sale.total, currency)}</td>
                    <td>${formatCurrency(sale.paid_amount, currency)}</td>
                    <td class="${sale.remaining_amount > 0 ? 'text-danger' : 'text-success'}">${formatCurrency(sale.remaining_amount, currency)}</td>
                    <td>${currency === 'YER' ? 'يمني' : 'سعودي'}</td>
                `;
                purchasesBody.appendChild(tr);
            });
            
            // Load payments
            const payments = await AppDB.queryAll('credit_payments', 'customer_id', customerId);
            const paymentsBody = document.getElementById('customer-payments-body');
            paymentsBody.innerHTML = '';
            
            payments.forEach(payment => {
                const currency = (payment.currency || 'SAR').toUpperCase();
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${formatDate(payment.created_at)}</td>
                    <td class="text-success fw-bold">${formatCurrency(payment.amount, currency)}</td>
                    <td>${currency === 'YER' ? 'يمني' : 'سعودي'}</td>
                `;
                paymentsBody.appendChild(tr);
            });
            
            currentCustomerId = customerId;
            
            const modal = new bootstrap.Modal(document.getElementById('customer-details-modal'));
            modal.show();
        } catch (error) {
            console.error('View customer error:', error);
            showToast('حدث خطأ أثناء تحميل تفاصيل العميل', 'danger');
        }
    }

    // Add payment
    async function addPayment() {
        const amount = parseFloat(document.getElementById('payment-amount').value);
        const currency = document.getElementById('payment-currency').value;
        
        if (!amount || amount <= 0) {
            showToast('يرجى إدخال مبلغ صحيح', 'warning');
            return;
        }
        
        try {
            const customer = await AppDB.getById('customers', currentCustomerId);
            
            // Convert amount to match customer's balance currency if different
            let customerCurrency = 'SAR';
            if (customer.balance > 0) {
                const sales = await AppDB.queryAll('sales', 'customer_id', currentCustomerId);
                if (sales.length > 0) {
                    const lastSale = sales.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0];
                    customerCurrency = (lastSale.currency || 'SAR').toUpperCase();
                }
            }
            
            // Check if payment currency matches customer balance currency
            if (currency !== customerCurrency) {
                showToast('يجب أن تكون عملة الدفع نفس عملة دين العميل (' + (customerCurrency === 'YER' ? 'ريال يمني' : 'ريال سعودي') + ')', 'warning');
                return;
            }
            
            if (amount > customer.balance) {
                showToast('المبلغ أكبر من المتبقي', 'warning');
                return;
            }
            
            // Add payment record
            await AppDB.add('credit_payments', {
                sale_id: 0,
                customer_id: currentCustomerId,
                amount: amount,
                currency: currency,
                notes: ''
            });
            
            // Update customer balance
            await AppDB.update('customers', currentCustomerId, {
                total_paid: customer.total_paid + amount,
                balance: customer.balance - amount
            });
            
            document.getElementById('payment-amount').value = '';
            
            showToast('تم إضافة الدفعة بنجاح');
            
            // Refresh customer details
            viewCustomerDetails(currentCustomerId);
            loadCustomers();
        } catch (error) {
            console.error('Add payment error:', error);
            showToast('حدث خطأ أثناء إضافة الدفعة', 'danger');
        }
    }

    // Load maintenance
    async function loadMaintenance() {
        try {
            const maintenance = await AppDB.getAll('maintenance', { sortBy: 'created_at', sortOrder: 'desc' });
            
            const pending = maintenance.filter(m => m.status === 'pending');
            const completed = maintenance.filter(m => m.status === 'completed');
            const delivered = maintenance.filter(m => m.status === 'delivered');
            
            renderMaintenanceTable('maintenance-pending-table', pending);
            renderMaintenanceTable('maintenance-completed-table', completed);
            renderMaintenanceTable('maintenance-delivered-table', delivered);
        } catch (error) {
            console.error('Load maintenance error:', error);
            showToast('حدث خطأ أثناء تحميل الصيانة', 'danger');
        }
    }

    // Render maintenance table
    function renderMaintenanceTable(tableId, items) {
        const tbody = document.querySelector(`#${tableId} tbody`);
        tbody.innerHTML = '';
        
        if (items.length === 0) {
            tbody.innerHTML = '<tr><td colspan="9" class="text-center">لا توجد أجهزة</td></tr>';
            return;
        }
        
        const statusNames = {
            pending: 'قيد الإصلاح',
            completed: 'مكتمل',
            delivered: 'تم التسليم'
        };
        
        const paymentStatusNames = {
            unpaid: 'غير مدفوع',
            partial: 'جزئي',
            paid: 'مدفوع'
        };
        
        const paymentStatusColors = {
            unpaid: 'bg-danger',
            partial: 'bg-warning',
            paid: 'bg-success'
        };
        
        items.forEach(item => {
            const price = item.estimated_price || 0;
            const paid = item.paid_amount || 0;
            const remaining = price - paid;
            const currency = item.currency || 'sar';
            
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${item.ticket_number}</td>
                <td>${item.customer_name}</td>
                <td>${item.customer_phone}</td>
                <td><small class="text-muted">${item.problem}</small></td>
                <td>${price > 0 ? formatCurrency(price, currency) : '-'}</td>
                <td>
                    ${price > 0 ? `
                    <span class="badge ${paymentStatusColors[item.payment_status || 'unpaid']}">${paymentStatusNames[item.payment_status || 'unpaid']}</span>
                    <small class="d-block text-muted">${formatCurrency(paid, currency)} / ${formatCurrency(price, currency)}</small>
                    ` : '-'}
                </td>
                <td>${formatDateOnly(item.created_at)}</td>
                ${tableId !== 'maintenance-delivered-table' ? `<td>${tableId === 'maintenance-completed-table' ? formatDateOnly(item.updated_at) : '-'}</td>` : ''}
                <td>
                    <button class="btn btn-sm btn-primary" onclick="App.viewMaintenanceDetails(${item.id})">
                        <i class="fas fa-eye"></i>
                    </button>
                </td>
            `;
            tbody.appendChild(tr);
        });
    }

    // View maintenance details
    async function viewMaintenanceDetails(id) {
        try {
            const item = await AppDB.getById('maintenance', id);
            if (!item) return;
            
            currentMaintenanceId = id;
            
            const paymentStatusNames = {
                unpaid: 'غير مدفوع',
                partial: 'جزئي',
                paid: 'مدفوع'
            };
            
            const paymentStatusColors = {
                unpaid: 'bg-danger',
                partial: 'bg-warning',
                paid: 'bg-success'
            };
            
            const remaining = (item.estimated_price || 0) - (item.paid_amount || 0);
            const currency = item.currency || 'sar';
            
            document.getElementById('maintenance-details-content').innerHTML = `
                <div class="row mb-2">
                    <div class="col-4"><strong>رقم التذكرة:</strong></div>
                    <div class="col-8">${item.ticket_number}</div>
                </div>
                <div class="row mb-2">
                    <div class="col-4"><strong>العميل:</strong></div>
                    <div class="col-8">${item.customer_name}</div>
                </div>
                <div class="row mb-2">
                    <div class="col-4"><strong>الجوال:</strong></div>
                    <div class="col-8">${item.customer_phone}</div>
                </div>
                <div class="row mb-2">
                    <div class="col-4"><strong>نوع الجهاز:</strong></div>
                    <div class="col-8">${item.device_type}</div>
                </div>
                <div class="row mb-2">
                    <div class="col-4"><strong>العطل:</strong></div>
                    <div class="col-8">${item.problem}</div>
                </div>
                <div class="row mb-2">
                    <div class="col-4"><strong>السعر المتوقع:</strong></div>
                    <div class="col-8">${formatCurrency(item.estimated_price || 0, currency)}</div>
                </div>
                <div class="row mb-2">
                    <div class="col-4"><strong>المدفوع:</strong></div>
                    <div class="col-8">${formatCurrency(item.paid_amount || 0, currency)}</div>
                </div>
                <div class="row mb-2">
                    <div class="col-4"><strong>المتبقي:</strong></div>
                    <div class="col-8 ${remaining > 0 ? 'text-danger' : 'text-success'}">${formatCurrency(remaining, currency)}</div>
                </div>
                <div class="row mb-2">
                    <div class="col-4"><strong>العملة:</strong></div>
                    <div class="col-8">${currency === 'yer' ? 'ريال يمني (ر.ي)' : 'ريال سعودي (ر.س)'}</div>
                </div>
                <div class="row mb-2">
                    <div class="col-4"><strong>حالة الدفع:</strong></div>
                    <div class="col-8"><span class="badge ${paymentStatusColors[item.payment_status || 'unpaid']}">${paymentStatusNames[item.payment_status || 'unpaid']}</span></div>
                </div>
                <div class="row mb-2">
                    <div class="col-4"><strong>الحالة:</strong></div>
                    <div class="col-8"><span class="badge bg-warning">${item.status === 'pending' ? 'قيد الإصلاح' : item.status === 'completed' ? 'مكتمل' : 'تم التسليم'}</span></div>
                </div>
            `;
            
            // Set values for updates
            document.getElementById('maint-estimated-price-update').value = item.estimated_price || 0;
            document.getElementById('maint-paid-update').value = item.paid_amount || 0;
            document.getElementById('maint-currency-update').value = currency;
            document.getElementById('maint-payment-update').value = item.payment_status || 'unpaid';
            document.getElementById('maint-status-update').value = item.status;
            
            const modal = new bootstrap.Modal(document.getElementById('maintenance-details-modal'));
            modal.show();
        } catch (error) {
            console.error('View maintenance error:', error);
        }
    }

    // Update maintenance status
    async function updateMaintenanceStatus() {
        const status = document.getElementById('maint-status-update').value;
        
        try {
            await AppDB.update('maintenance', currentMaintenanceId, { status });
            showToast('تم تحديث الحالة بنجاح');
            loadMaintenance();
            
            const modal = bootstrap.Modal.getInstance(document.getElementById('maintenance-details-modal'));
            modal.hide();
        } catch (error) {
            console.error('Update status error:', error);
            showToast('حدث خطأ أثناء تحديث الحالة', 'danger');
        }
    }
    
    // Update maintenance payment
    async function updateMaintenancePayment() {
        const estimatedPrice = parseFloat(document.getElementById('maint-estimated-price-update').value) || 0;
        const paidAmount = parseFloat(document.getElementById('maint-paid-update').value) || 0;
        const currency = document.getElementById('maint-currency-update').value;
        const paymentStatus = document.getElementById('maint-payment-update').value;
        
        try {
            await AppDB.update('maintenance', currentMaintenanceId, {
                estimated_price: estimatedPrice,
                paid_amount: paidAmount,
                currency: currency,
                payment_status: paymentStatus
            });
            
            showToast('تم تحديث معلومات الدفع بنجاح');
            loadMaintenance();
            
            // Refresh the details modal
            viewMaintenanceDetails(currentMaintenanceId);
        } catch (error) {
            console.error('Update payment error:', error);
            showToast('حدث خطأ أثناء تحديث الدفع', 'danger');
        }
    }

    // Load returns page
    async function loadReturns() {
        try {
            // Hide current return info initially
            document.getElementById('current-return-info').style.display = 'none';
            
            // Load exchange products dropdown
            const products = await AppDB.getAll('products');
            const exchangeSelect = document.getElementById('exchange-product');
            exchangeSelect.innerHTML = '<option value="">-- اختر منتج --</option>';
            
            products.filter(p => p.quantity > 0).forEach(product => {
                const option = document.createElement('option');
                option.value = product.id;
                option.textContent = `${product.name} - ${formatCurrency(product.sell_price_sar)} / ${formatCurrency(product.sell_price_yer, 'YER')}`;
                exchangeSelect.appendChild(option);
            });
            
            // Load returns history
            loadReturnsHistory();
        } catch (error) {
            console.error('Load returns error:', error);
        }
    }

    // Load returns history
    async function loadReturnsHistory() {
        try {
            const returns = await AppDB.getAll('returns', { sortBy: 'created_at', sortOrder: 'desc' });
            
            const tbody = document.querySelector('#returns-table tbody');
            tbody.innerHTML = '';
            
            if (returns.length === 0) {
                tbody.innerHTML = '<tr><td colspan="7" class="text-center">لا توجد مرتجعات أو استبدالات</td></tr>';
                return;
            }
            
            const reasonNames = {
                defective: 'منتج معيب',
                wrong_item: 'منتج مختلف',
                size: 'مقاس غير مناسب',
                changed_mind: 'تغيير رأي',
                other: 'أخرى'
            };
            
            returns.forEach(ret => {
                const tr = document.createElement('tr');
                const currency = ret.exchange_currency || 'SAR';
                
                let priceDiffDisplay = '-';
                if (ret.price_difference !== null && ret.price_difference !== undefined) {
                    if (ret.price_difference > 0) {
                        priceDiffDisplay = `<span class="text-danger fw-bold">${formatCurrency(ret.price_difference, currency)}</span> <span class="badge bg-danger">دفع</span>`;
                    } else if (ret.price_difference < 0) {
                        priceDiffDisplay = `<span class="text-success fw-bold">${formatCurrency(Math.abs(ret.price_difference), currency)}</span> <span class="badge bg-success">استرداد</span>`;
                    } else {
                        priceDiffDisplay = '<span class="text-muted">لا يوجد</span>';
                    }
                }
                
                tr.innerHTML = `
                    <td>${formatDate(ret.created_at)}</td>
                    <td>
                        <strong>${ret.returned_product_name}</strong>
                        ${ret.reason ? `<br><small class="text-muted">${reasonNames[ret.reason] || ret.reason}</small>` : ''}
                    </td>
                    <td>
                        ${ret.customer_name || '-'}
                        ${ret.customer_phone ? `<br><small class="text-muted">${ret.customer_phone}</small>` : ''}
                    </td>
                    <td>
                        ${ret.exchange_product_name || '-'}
                        ${ret.exchange_product_imei ? `<br><small class="text-muted">IMEI: ${ret.exchange_product_imei}</small>` : ''}
                    </td>
                    <td>${priceDiffDisplay}</td>
                    <td>
                        <span class="badge ${ret.condition === 'good' ? 'bg-success' : 'bg-danger'}">
                            ${ret.condition === 'good' ? 'جيد' : 'تالف'}
                        </span>
                    </td>
                    <td>
                        ${ret.notes || '-'}
                        ${ret.sale_id ? `<br><small class="text-info">فاتورة: ${ret.sale_id}</small>` : ''}
                    </td>
                `;
                tbody.appendChild(tr);
            });
        } catch (error) {
            console.error('Load returns history error:', error);
        }
    }

    // Handle return form submission
    async function handleReturn(e) {
        e.preventDefault();
        
        const imei = document.getElementById('return-imei').value;
        const customerName = document.getElementById('return-customer-name').value;
        const customerPhone = document.getElementById('return-customer-phone').value;
        const reason = document.getElementById('return-reason').value;
        const condition = document.getElementById('return-condition').value;
        const notes = document.getElementById('return-notes').value;
        
        if (!imei) {
            showToast('يرجى إدخال أو مسح IMEI', 'warning');
            return;
        }
        
        try {
            // Find the product by IMEI
            const products = await AppDB.getAll('products');
            const product = products.find(p => p.imei === imei);
            
            if (!product) {
                showToast('المنتج غير موجود في المخزون - يمكن استلامه كمنتج مرجوع جديد', 'info');
            }
            
            // Store return data temporarily
            window.pendingReturn = {
                product_id: product?.id || null,
                product_name: product?.name || 'منتج غير مسجل',
                imei: imei,
                customer_name: customerName,
                customer_phone: customerPhone,
                reason,
                condition,
                notes
            };
            
            // Show current return info
            document.getElementById('current-return-info').style.display = 'block';
            document.getElementById('info-returned-product').textContent = window.pendingReturn.product_name + ` (IMEI: ${imei})`;
            document.getElementById('info-customer').textContent = customerName || 'غير محدد';
            document.getElementById('info-condition').textContent = condition === 'good' ? 'حالة جيدة' : 'تالف';
            
            showToast(`تم استلام ${window.pendingReturn.product_name} - الآن يمكنك إضافة منتج بديل`);
            
            // Focus on exchange product selection
            document.getElementById('exchange-product').focus();
            
        } catch (error) {
            console.error('Handle return error:', error);
            showToast('حدث خطأ أثناء معالجة المرتجع', 'danger');
        }
    }

    // Handle exchange form submission
    async function handleExchange(e) {
        e.preventDefault();
        
        const exchangeProductId = document.getElementById('exchange-product').value;
        const currency = document.getElementById('exchange-currency').value;
        const paymentMethod = document.getElementById('exchange-payment-method').value;
        const exchangeAmount = parseFloat(document.getElementById('exchange-amount').value) || 0;
        
        if (!window.pendingReturn) {
            showToast('يرجى استلام منتج مرجوع أولاً', 'warning');
            return;
        }
        
        try {
            const returnData = window.pendingReturn;
            
            // If there's an exchange product
            let exchangeProduct = null;
            let priceDifference = 0;
            let exchangeRecord = null;
            
            if (exchangeProductId) {
                const parsedProductId = parseInt(exchangeProductId);
                if (isNaN(parsedProductId)) {
                    showToast('يرجى اختيار منتج بديل صحيح', 'warning');
                    return;
                }
                
                exchangeProduct = await AppDB.getById('products', parsedProductId);
                
                if (!exchangeProduct || exchangeProduct.quantity <= 0) {
                    showToast('المنتج البديل غير متوفر', 'warning');
                    return;
                }
                
                // Get the exchange product price
                const exchangePrice = currency === 'yer' ? (exchangeProduct.sell_price_yer || 0) : (exchangeProduct.sell_price_sar || 0);
                
                // Calculate price difference
                if (paymentMethod === 'refund') {
                    priceDifference = -exchangeAmount;
                } else if (paymentMethod === 'additional') {
                    priceDifference = exchangeAmount;
                }
                
                // Update exchange product quantity - reduce by 1
                await AppDB.update('products', exchangeProduct.id, {
                    name: exchangeProduct.name,
                    category: exchangeProduct.category,
                    imei: exchangeProduct.imei,
                    quantity: exchangeProduct.quantity - 1,
                    cost_price: exchangeProduct.cost_price,
                    sell_price_sar: exchangeProduct.sell_price_sar,
                    sell_price_yer: exchangeProduct.sell_price_yer,
                    notes: exchangeProduct.notes
                });
                
                // Create a sales record for the exchange product
                const invoiceNumber = await AppDB.generateInvoiceNumber();
                
                exchangeRecord = await AppDB.add('sales', {
                    invoice_number: invoiceNumber,
                    customer_id: null,
                    customer_name: returnData.customer_name || 'عميل استبدال',
                    customer_phone: returnData.customer_phone || '',
                    payment_method: paymentMethod === 'refund' ? 'cash' : (paymentMethod === 'additional' ? 'cash' : 'cash'),
                    currency: currency,
                    subtotal: exchangePrice,
                    tax: 0,
                    total: exchangePrice,
                    paid_amount: paymentMethod === 'refund' ? 0 : exchangePrice,
                    remaining_amount: paymentMethod === 'refund' ? exchangePrice : 0,
                    items: JSON.stringify([{
                        id: exchangeProduct.id,
                        name: exchangeProduct.name,
                        imei: exchangeProduct.imei,
                        price: exchangePrice,
                        currency: currency,
                        quantity: 1,
                        maxQuantity: exchangeProduct.quantity
                    }]),
                    user_id: Auth.getCurrentUser()?.id,
                    notes: `استبدال/إرجاع - المنتج الأصلي: ${returnData.product_name}`
                });
                
                // If there's a refund, record it as a negative sale or expense
                if (paymentMethod === 'refund' && exchangeAmount > 0) {
                    await AppDB.add('expenses', {
                        date: new Date().toISOString().split('T')[0],
                        type: 'refund',
                        amount: exchangeAmount,
                        description: `استرداد فرق سعر للاستبدال - العميل: ${returnData.customer_name || 'غير معروف'} - المنتج: ${returnData.product_name}`
                    });
                }
                
                // If customer paid additional amount, record it as part of the sale
                if (paymentMethod === 'additional' && exchangeAmount > 0) {
                    // The additional amount is already included in the sales record
                }
            }
            
            // Add returned product to inventory (if in good condition)
            if (returnData.condition === 'good' && returnData.product_id) {
                const originalProduct = await AppDB.getById('products', returnData.product_id);
                if (originalProduct) {
                    await AppDB.update('products', originalProduct.id, {
                        name: originalProduct.name,
                        category: originalProduct.category,
                        imei: originalProduct.imei,
                        quantity: originalProduct.quantity + 1,
                        cost_price: originalProduct.cost_price,
                        sell_price_sar: originalProduct.sell_price_sar,
                        sell_price_yer: originalProduct.sell_price_yer,
                        notes: originalProduct.notes
                    });
                }
            }
            
            // Create return/exchange record with all details
            await AppDB.add('returns', {
                returned_product_id: returnData.product_id,
                returned_product_name: returnData.product_name,
                customer_name: returnData.customer_name,
                customer_phone: returnData.customer_phone,
                reason: returnData.reason,
                condition: returnData.condition,
                notes: returnData.notes,
                exchange_product_id: exchangeProduct?.id || null,
                exchange_product_name: exchangeProduct?.name || null,
                exchange_product_imei: exchangeProduct?.imei || null,
                exchange_currency: currency,
                exchange_price: exchangeProduct ? (currency === 'yer' ? exchangeProduct.sell_price_yer : exchangeProduct.sell_price_sar) : 0,
                price_difference: priceDifference,
                payment_method: paymentMethod,
                sale_id: exchangeRecord || null,
                user_id: Auth.getCurrentUser()?.id
            });
            
            // Generate success message
            if (priceDifference < 0) {
                showToast(`تم إتمام الاستبدال بنجاح - استرداد: ${formatCurrency(Math.abs(priceDifference), currency)}`);
            } else if (priceDifference > 0) {
                showToast(`تم إتمام الاستبدال بنجاح - دفع فرق: ${formatCurrency(priceDifference, currency)}`);
            } else if (exchangeProduct) {
                showToast('تم إتمام الاستبدال بنجاح - لا يوجد فرق بالسعر');
            } else {
                showToast('تم استلام المنتج المرجوع بنجاح');
            }
            
            // Clear pending return
            window.pendingReturn = null;
            
            // Reset forms
            document.getElementById('exchange-form').reset();
            document.getElementById('return-form').reset();
            
            // Refresh all relevant data
            loadReturns();
            loadInventory();
            loadDashboard();
            
        } catch (error) {
            console.error('Handle exchange error:', error);
            showToast('حدث خطأ أثناء إتمام الاستبدال: ' + error.message, 'danger');
        }
    }

    // Handle scan return IMEI
    async function handleScanReturnIMEI() {
        try {
            if (typeof cordova !== 'undefined' && cordova.plugins && cordova.plugins.barcodeScanner) {
                cordova.plugins.barcodeScanner.scan(
                    function(result) {
                        document.getElementById('return-imei').value = result.text;
                        showToast('تم قراءة IMEI بنجاح');
                    },
                    function(error) {
                        showToast('فشل قراءة الباركود', 'warning');
                    }
                );
            } else {
                // Fallback for browser testing
                const barcode = prompt('أدخل رقم IMEI أو الباركود:');
                if (barcode) {
                    document.getElementById('return-imei').value = barcode;
                }
            }
        } catch (error) {
            console.error('Barcode scan error:', error);
            showToast('حدث خطأ أثناء قراءة الباركود', 'danger');
        }
    }

    // Load expenses
    async function loadExpenses() {
        try {
            const dateFilter = document.getElementById('expense-date-filter').value;
            const categoryFilter = document.getElementById('expense-category-filter').value;
            
            let expenses = await AppDB.getAll('expenses', { sortBy: 'date', sortOrder: 'desc' });
            
            if (dateFilter) {
                expenses = expenses.filter(e => e.date === dateFilter);
            }
            
            if (categoryFilter) {
                expenses = expenses.filter(e => e.type === categoryFilter);
            }
            
            const tbody = document.querySelector('#expenses-table tbody');
            tbody.innerHTML = '';
            
            let totalSAR = 0;
            let totalYER = 0;
            
            const typeNames = {
                rent: 'إيجار',
                salaries: 'رواتب',
                utilities: 'فواتير',
                other: 'أخرى'
            };
            
            const isAdmin = Auth.isAdmin();
            
            if (expenses.length === 0) {
                tbody.innerHTML = '<tr><td colspan="6" class="text-center">لا توجد مصاريف</td></tr>';
            } else {
                expenses.forEach(expense => {
                    const currency = expense.currency || 'sar';
                    if (currency === 'yer') {
                        totalYER += expense.amount;
                    } else {
                        totalSAR += expense.amount;
                    }
                    const tr = document.createElement('tr');
                    tr.innerHTML = `
                        <td>${formatDateOnly(expense.date)}</td>
                        <td>${typeNames[expense.type] || expense.type}</td>
                        <td>${expense.description || '-'}</td>
                        <td class="text-danger">${formatCurrency(expense.amount, currency.toUpperCase())}</td>
                        <td><span class="badge ${currency === 'yer' ? 'bg-warning' : 'bg-primary'}">${currency === 'yer' ? 'يمني' : 'سعودي'}</span></td>
                        <td>
                            ${isAdmin ? `
                            <button class="btn btn-sm btn-danger" onclick="App.deleteExpense(${expense.id})">
                                <i class="fas fa-trash"></i>
                            </button>
                            ` : '-'}
                        </td>
                    `;
                    tbody.appendChild(tr);
                });
            }
            
            document.getElementById('total-expenses').textContent = `${formatCurrency(totalSAR)} / ${formatCurrency(totalYER, 'YER')}`;
            document.getElementById('total-expenses-sar').textContent = formatCurrency(totalSAR) + ' (سعودي)';
            document.getElementById('total-expenses-yer').textContent = formatCurrency(totalYER, 'YER') + ' (يمني)';
        } catch (error) {
            console.error('Load expenses error:', error);
            showToast('حدث خطأ أثناء تحميل المصاريف', 'danger');
        }
    }

    // Handle export inventory
    async function handleExportInventory() {
        if (!Auth.isAdmin()) {
            showToast('ليس لديك صلاحية لتصدير المخزون', 'warning');
            return;
        }
        
        try {
            const products = await AppDB.getAll('products');
            const csvContent = [
                ['الاسم', 'التصنيف', 'IMEI', 'الكمية', 'سعر الشراء', 'سعر البيع (س)', 'سعر البيع (ي)'].join(',') + '\n',
                ...products.map(p => [
                    p.name,
                    p.category,
                    p.imei,
                    p.quantity,
                    p.cost_price,
                    p.sell_price_sar || 0,
                    p.sell_price_yer || 0
                ].join(',')).join('\n')
            ].join('\n');
            
            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `inventory-${new Date().toISOString().split('T')[0]}.csv`;
            a.click();
            URL.revokeObjectURL(url);
            
            showToast('تم تصدير المخزون بنجاح');
        } catch (error) {
            console.error('Export error:', error);
            showToast('حدث خطأ أثناء تصدير المخزون', 'danger');
        }
    }

    // Load reports
    async function loadReports() {
        // Set default dates
        const today = new Date().toISOString().split('T')[0];
        const firstDayOfMonth = new Date(today.getFullYear(), today.getMonth(), 1).toISOString().split('T')[0];
        
        document.getElementById('report-from-date').value = firstDayOfMonth;
        document.getElementById('report-to-date').value = today;
        
        // Generate default report
        generateReport();
    }

    // Generate report
    async function generateReport() {
        const type = document.getElementById('report-type').value;
        const fromDate = document.getElementById('report-from-date').value;
        const toDate = document.getElementById('report-to-date').value;
        
        try {
            let data = [];
            let title = '';
            
            switch (type) {
                case 'sales':
                    data = await AppDB.getByDateRange('sales', 'created_at', fromDate, toDate + 'T23:59:59');
                    title = 'تقرير المبيعات';
                    renderSalesReport(data, fromDate, toDate);
                    break;
                case 'profits':
                    const sales = await AppDB.getByDateRange('sales', 'created_at', fromDate, toDate + 'T23:59:59');
                    const expenses = await AppDB.getByDateRange('expenses', 'date', fromDate, toDate + 'T23:59:59');
                    renderProfitsReport(sales, expenses, fromDate, toDate);
                    break;
                case 'debts':
                    const customers = await AppDB.getAll('customers');
                    data = customers.filter(c => c.balance > 0);
                    title = 'تقرير الديون';
                    renderDebtsReport(data, fromDate, toDate);
                    break;
                case 'inventory':
                    data = await AppDB.getAll('products');
                    title = 'تقرير الجرد';
                    renderInventoryReport(data, fromDate, toDate);
                    break;
                case 'maintenance':
                    data = await AppDB.getByDateRange('maintenance', 'created_at', fromDate, toDate + 'T23:59:59');
                    title = 'تقرير الصيانة';
                    renderMaintenanceReport(data, fromDate, toDate);
                    break;
            }
            
            // Scroll to report results after generation
            setTimeout(() => {
                const reportCard = document.querySelector('#reports-page .col-md-9 .card');
                if (reportCard) {
                    reportCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
            }, 100);
            
        } catch (error) {
            console.error('Generate report error:', error);
            showToast('حدث خطأ أثناء إنشاء التقرير', 'danger');
        }
    }

    // Render sales report
    function renderSalesReport(sales, fromDate, toDate) {
        const table = document.getElementById('report-table');
        table.querySelector('thead').innerHTML = `
            <tr>
                <th>التاريخ</th>
                <th>رقم الفاتورة</th>
                <th>العميل</th>
                <th>المنتجات</th>
                <th>الإجمالي</th>
                <th>العملة</th>
                <th>طريقة الدفع</th>
            </tr>
        `;
        
        const tbody = table.querySelector('tbody');
        tbody.innerHTML = '';
        
        let totalSAR = 0;
        let totalYER = 0;
        let totalItems = 0;
        
        if (sales.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" class="text-center">لا توجد مبيعات في هذه الفترة</td></tr>';
        } else {
            sales.forEach(sale => {
                const currency = (sale.currency || 'SAR').toUpperCase();
                if (currency === 'YER') {
                    totalYER += sale.total;
                } else {
                    totalSAR += sale.total;
                }
                
                const items = JSON.parse(sale.items || '[]');
                totalItems += items.length;
                const itemsList = items.map(i => `${i.name} (${i.quantity})`).join(', ');
                
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${formatDateOnly(sale.created_at)}</td>
                    <td><strong>${sale.invoice_number}</strong></td>
                    <td>${sale.customer_name || '-'}</td>
                    <td><small>${itemsList}</small></td>
                    <td class="fw-bold">${formatCurrency(sale.total, currency)}</td>
                    <td>${currency === 'YER' ? '<span class="badge bg-warning">يمني</span>' : '<span class="badge bg-primary">سعودي</span>'}</td>
                    <td>${sale.payment_method === 'cash' ? 'نقدي' : sale.payment_method === 'card' ? 'بطاقة' : 'آجل'}</td>
                `;
                tbody.appendChild(tr);
            });
        }
        
        // Add summary row
        const summaryRow = document.createElement('tr');
        summaryRow.className = 'table-success fw-bold';
        summaryRow.innerHTML = `
            <td colspan="4">
                <strong>الإجمالي:</strong>
                <span class="text-muted ms-2">(${sales.length} فاتورة، ${totalItems} منتج)</span>
            </td>
            <td>
                ${formatCurrency(totalSAR)} (س) <br>
                ${formatCurrency(totalYER, 'YER')} (ي)
            </td>
            <td colspan="2"></td>
        `;
        tbody.appendChild(summaryRow);
        
        // Add date range info
        const infoRow = document.createElement('tr');
        infoRow.innerHTML = `<td colspan="7" class="text-center text-muted"><small>الفترة: ${formatDateOnly(fromDate)} إلى ${formatDateOnly(toDate)}</small></td>`;
        tbody.appendChild(infoRow);
        
        // Update chart
        renderReportChart('bar', sales.map(s => formatDateOnly(s.created_at)), sales.map(s => s.total), 'المبيعات');
    }

    // Render profits report
    function renderProfitsReport(sales, expenses, fromDate, toDate) {
        const table = document.getElementById('report-table');
        table.querySelector('thead').innerHTML = `
            <tr>
                <th>البند</th>
                <th>التفاصيل</th>
                <th>المبلغ</th>
            </tr>
        `;
        
        const tbody = table.querySelector('tbody');
        tbody.innerHTML = '';
        
        // Calculate sales by currency
        let salesSAR = 0;
        let salesYER = 0;
        sales.forEach(s => {
            const currency = (s.currency || 'SAR').toUpperCase();
            if (currency === 'YER') {
                salesYER += s.subtotal;
            } else {
                salesSAR += s.subtotal;
            }
        });
        
        // Calculate expenses by currency
        let expensesSAR = 0;
        let expensesYER = 0;
        expenses.forEach(e => {
            const currency = (e.currency || 'sar').toUpperCase();
            if (currency === 'YER') {
                expensesYER += e.amount;
            } else {
                expensesSAR += e.amount;
            }
        });
        
        // Calculate profit by currency separately
        const profitSAR = salesSAR - expensesSAR;
        const profitYER = salesYER - expensesYER;

        // Add a note about currency separation
        console.log('ملاحظة: الأرباح محسوبة بشكل منفصل لكل عملة ولا يتم دمج العملات مع بعضها');
        
        // Sales row - SAR
        const salesSARRow = document.createElement('tr');
        salesSARRow.innerHTML = `
            <td><strong>إجمالي المبيعات (سعودي)</strong></td>
            <td><small class="text-muted">${sales.filter(s => (s.currency || 'SAR').toUpperCase() !== 'YER').length} عملية بيع</small></td>
            <td class="text-success fw-bold">${formatCurrency(salesSAR)}</td>
        `;
        tbody.appendChild(salesSARRow);
        
        // Sales row - YER
        const salesYERRow = document.createElement('tr');
        salesYERRow.innerHTML = `
            <td><strong>إجمالي المبيعات (يمني)</strong></td>
            <td><small class="text-muted">${sales.filter(s => (s.currency || 'SAR').toUpperCase() === 'YER').length} عملية بيع</small></td>
            <td class="text-success fw-bold">${formatCurrency(salesYER, 'YER')}</td>
        `;
        tbody.appendChild(salesYERRow);
        
        // Expenses row - SAR
        const expenseSARRow = document.createElement('tr');
        expenseSARRow.innerHTML = `
            <td><strong>إجمالي المصاريف (سعودي)</strong></td>
            <td><small class="text-muted">${expenses.filter(e => (e.currency || 'sar').toUpperCase() !== 'YER').length} مصروف</small></td>
            <td class="text-danger fw-bold">${formatCurrency(expensesSAR)}</td>
        `;
        tbody.appendChild(expenseSARRow);
        
        // Expenses row - YER
        const expenseYERRow = document.createElement('tr');
        expenseYERRow.innerHTML = `
            <td><strong>إجمالي المصاريف (يمني)</strong></td>
            <td><small class="text-muted">${expenses.filter(e => (e.currency || 'sar').toUpperCase() === 'YER').length} مصروف</small></td>
            <td class="text-danger fw-bold">${formatCurrency(expensesYER, 'YER')}</td>
        `;
        tbody.appendChild(expenseYERRow);
        
        // Net profit row - SAR
        const profitSARRow = document.createElement('tr');
        profitSARRow.className = 'table-success';
        profitSARRow.innerHTML = `
            <td><strong>صافي الربح (سعودي)</strong></td>
            <td><small class="text-muted">المبيعات - المصاريف</small></td>
            <td class="fw-bold" style="font-size: 18px;">${formatCurrency(profitSAR)}</td>
        `;
        tbody.appendChild(profitSARRow);
        
        // Net profit row - YER
        const profitYERRow = document.createElement('tr');
        profitYERRow.className = 'table-success';
        profitYERRow.innerHTML = `
            <td><strong>صافي الربح (يمني)</strong></td>
            <td><small class="text-muted">المبيعات - المصاريف</small></td>
            <td class="fw-bold" style="font-size: 18px;">${formatCurrency(profitYER, 'YER')}</td>
        `;
        tbody.appendChild(profitYERRow);
        
        // Add date range info
        const infoRow = document.createElement('tr');
        infoRow.innerHTML = `<td colspan="3" class="text-center text-muted"><small>الفترة: ${formatDateOnly(fromDate)} إلى ${formatDateOnly(toDate)}</small></td>`;
        tbody.appendChild(infoRow);
        
        // Update chart - show both currencies separately
        renderReportChart('bar', ['مبيعات (س)', 'مبيعات (ي)', 'مصروفات (س)', 'مصروفات (ي)'], [salesSAR, salesYER, expensesSAR, expensesYER], '');
    }

    // Render debts report
    function renderDebtsReport(customers, fromDate, toDate) {
        const table = document.getElementById('report-table');
        table.querySelector('thead').innerHTML = `
            <tr>
                <th>العميل</th>
                <th>الجوال</th>
                <th>إجمالي المشتريات</th>
                <th>المدفوع</th>
                <th>المتبقي</th>
                <th>منذ</th>
            </tr>
        `;
        
        const tbody = table.querySelector('tbody');
        tbody.innerHTML = '';
        
        const total = customers.reduce((sum, c) => sum + c.balance, 0);
        
        if (customers.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" class="text-center">لا توجد ديون</td></tr>';
        } else {
            customers.forEach(customer => {
                const daysSince = Math.floor((Date.now() - new Date(customer.updated_at).getTime()) / (1000 * 60 * 60 * 24));
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td><strong>${customer.name}</strong></td>
                    <td>${customer.phone}</td>
                    <td>${formatCurrency(customer.total_purchases)}</td>
                    <td class="text-success">${formatCurrency(customer.total_paid)}</td>
                    <td class="text-danger fw-bold">${formatCurrency(customer.balance)}</td>
                    <td>${daysSince} يوم</td>
                `;
                tbody.appendChild(tr);
            });
            
            // Add total row
            const totalRow = document.createElement('tr');
            totalRow.className = 'table-warning fw-bold';
            totalRow.innerHTML = `
                <td colspan="4">إجمالي الديون المستحقة:</td>
                <td class="text-danger" style="font-size: 18px;">${formatCurrency(total)}</td>
                <td>${customers.length} عميل</td>
            `;
            tbody.appendChild(totalRow);
        }
        
        // Add date range info
        const infoRow = document.createElement('tr');
        infoRow.innerHTML = `<td colspan="6" class="text-center text-muted"><small>آخر تحديث: ${formatDateOnly(toDate)}</small></td>`;
        tbody.appendChild(infoRow);
        
        // Update chart
        renderReportChart('pie', customers.slice(0, 10).map(c => c.name), customers.slice(0, 10).map(c => c.balance), '');
    }

    // Render inventory report
    function renderInventoryReport(products, fromDate, toDate) {
        const table = document.getElementById('report-table');
        table.querySelector('thead').innerHTML = `
            <tr>
                <th>المنتج</th>
                <th>الفئة</th>
                <th>IMEI</th>
                <th>الكمية</th>
                <th>سعر التكلفة</th>
                <th>سعر البيع (س)</th>
                <th>سعر البيع (ي)</th>
                <th>قيمة المخزون</th>
            </tr>
        `;
        
        const tbody = table.querySelector('tbody');
        tbody.innerHTML = '';
        
        const categoryNames = {
            phones: 'جهاز',
            accessories: 'إكسسوار',
            spare_parts: 'قطعة غيار'
        };
        
        let totalQuantity = 0;
        let totalCostValue = 0;
        let totalSARValue = 0;
        let totalYERValue = 0;
        
        if (products.length === 0) {
            tbody.innerHTML = '<tr><td colspan="8" class="text-center">لا توجد منتجات في المخزون</td></tr>';
        } else {
            products.forEach(product => {
                totalQuantity += product.quantity;
                const costValue = product.quantity * product.cost_price;
                const sarValue = product.quantity * (product.sell_price_sar || 0);
                const yerValue = product.quantity * (product.sell_price_yer || 0);
                totalCostValue += costValue;
                totalSARValue += sarValue;
                totalYERValue += yerValue;
                
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td><strong>${product.name}</strong></td>
                    <td>${categoryNames[product.category] || product.category}</td>
                    <td><small class="text-muted">${product.imei || '-'}</small></td>
                    <td><span class="${product.quantity <= 5 ? 'text-danger fw-bold' : ''}">${product.quantity}</span></td>
                    <td>${formatCurrency(product.cost_price)}</td>
                    <td>${formatCurrency(product.sell_price_sar || 0)}</td>
                    <td>${formatCurrency(product.sell_price_yer || 0, 'YER')}</td>
                    <td class="fw-bold">${formatCurrency(costValue)}</td>
                `;
                tbody.appendChild(tr);
            });
        }
        
        // Add total row
        const totalRow = document.createElement('tr');
        totalRow.className = 'table-warning fw-bold';
        totalRow.innerHTML = `
            <td colspan="3">الإجمالي</td>
            <td>${totalQuantity}</td>
            <td>-</td>
            <td>${formatCurrency(totalSARValue)}</td>
            <td>${formatCurrency(totalYERValue, 'YER')}</td>
            <td>${formatCurrency(totalCostValue)}</td>
        `;
        tbody.appendChild(totalRow);
        
        // Add date range info
        const infoRow = document.createElement('tr');
        infoRow.innerHTML = `<td colspan="8" class="text-center text-muted"><small>تاريخ التقرير: ${formatDateOnly(toDate)}</small></td>`;
        tbody.appendChild(infoRow);
        
        // Update chart
        const topProducts = products.filter(p => p.quantity > 0).sort((a, b) => (b.quantity * b.cost_price) - (a.quantity * a.cost_price)).slice(0, 10);
        renderReportChart('bar', topProducts.map(p => p.name), topProducts.map(p => p.quantity * p.cost_price), 'قيمة المخزون');
    }

    // Render maintenance report
    function renderMaintenanceReport(items, fromDate, toDate) {
        const table = document.getElementById('report-table');
        table.querySelector('thead').innerHTML = `
            <tr>
                <th>رقم التذكرة</th>
                <th>العميل</th>
                <th>الجوال</th>
                <th>نوع الجهاز</th>
                <th>العطل</th>
                <th>السعر</th>
                <th>الحالة</th>
                <th>التاريخ</th>
            </tr>
        `;
        
        const tbody = table.querySelector('tbody');
        tbody.innerHTML = '';
        
        const statusNames = {
            pending: 'قيد الإصلاح',
            completed: 'مكتمل',
            delivered: 'تم التسليم'
        };
        
        const statusColors = {
            pending: 'bg-warning',
            completed: 'bg-success',
            delivered: 'bg-info'
        };
        
        if (items.length === 0) {
            tbody.innerHTML = '<tr><td colspan="8" class="text-center">لا توجد أجهزة صيانة في هذه الفترة</td></tr>';
        } else {
            items.forEach(item => {
                const currency = item.currency || 'sar';
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td><strong>${item.ticket_number}</strong></td>
                    <td>${item.customer_name}</td>
                    <td><small>${item.customer_phone}</small></td>
                    <td>${item.device_type}</td>
                    <td><small class="text-muted">${item.problem}</small></td>
                    <td class="fw-bold">${formatCurrency(item.estimated_price || 0, currency)}</td>
                    <td><span class="badge ${statusColors[item.status]}">${statusNames[item.status]}</span></td>
                    <td>${formatDateOnly(item.created_at)}</td>
                `;
                tbody.appendChild(tr);
            });
        }
        
        // Add summary row
        const pending = items.filter(i => i.status === 'pending').length;
        const completed = items.filter(i => i.status === 'completed').length;
        const delivered = items.filter(i => i.status === 'delivered').length;
        
        const summaryRow = document.createElement('tr');
        summaryRow.className = 'table-info';
        summaryRow.innerHTML = `
            <td colspan="4"><strong>الإجمالي: ${items.length} جهاز</strong></td>
            <td colspan="4">
                <span class="badge bg-warning">قيد الإصلاح: ${pending}</span>
                <span class="badge bg-success">مكتمل: ${completed}</span>
                <span class="badge bg-info">تم التسليم: ${delivered}</span>
            </td>
        `;
        tbody.appendChild(summaryRow);
        
        // Add date range info
        const infoRow = document.createElement('tr');
        infoRow.innerHTML = `<td colspan="8" class="text-center text-muted"><small>الفترة: ${formatDateOnly(fromDate)} إلى ${formatDateOnly(toDate)}</small></td>`;
        tbody.appendChild(infoRow);
        
        // Update chart
        renderReportChart('pie', ['قيد الإصلاح', 'مكتمل', 'تم التسليم'], [pending, completed, delivered], '');
    }

    // Render report chart
    function renderReportChart(type, labels, data, label) {
        const ctx = document.getElementById('report-chart');
        if (!ctx) return;
        
        if (charts.report) {
            charts.report.destroy();
        }
        
        charts.report = new Chart(ctx, {
            type: type,
            data: {
                labels,
                datasets: [{
                    label,
                    data,
                    backgroundColor: [
                        'rgba(26, 54, 93, 0.8)',
                        'rgba(56, 161, 105, 0.8)',
                        'rgba(214, 158, 46, 0.8)',
                        'rgba(229, 62, 62, 0.8)',
                        'rgba(49, 130, 206, 0.8)'
                    ],
                    borderWidth: 1
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'bottom'
                    }
                }
            }
        });
    }

    // Print report - Creates a dedicated print window with all data
    async function printReport() {
        try {
            const storeName = await AppDB.getSetting('store_name') || 'الاصيل فون';
            const storePhone = await AppDB.getSetting('store_phone') || '776314314 - 733733413';
            
            // Get the report table HTML
            const reportCard = document.querySelector('#reports-page .card');
            const table = document.getElementById('report-table');
            
            // Get report type and date range
            const reportType = document.getElementById('report-type').value;
            const fromDate = document.getElementById('report-from-date').value;
            const toDate = document.getElementById('report-to-date').value;
            
            const reportTypeNames = {
                sales: 'تقرير المبيعات',
                profits: 'تقرير الأرباح',
                debts: 'تقرير الديون',
                inventory: 'تقرير الجرد',
                maintenance: 'تقرير الصيانة'
            };
            
            const reportTitle = reportTypeNames[reportType] || 'التقرير';
            
            // Create print window content
            const printContent = `
                <!DOCTYPE html>
                <html dir="rtl" lang="ar">
                <head>
                    <title>${reportTitle}</title>
                    <style>
                        * {
                            margin: 0;
                            padding: 0;
                            box-sizing: border-box;
                        }
                        
                        @page {
                            size: landscape;
                            margin: 0.5cm;
                        }
                        
                        @media print {
                            body {
                                font-family: 'Segoe UI', 'Tahoma', 'Geneva', 'Verdana', sans-serif;
                                font-size: 11px;
                                line-height: 1.4;
                                -webkit-print-color-adjust: exact;
                                print-color-adjust: exact;
                            }
                            
                            @page {
                                size: landscape;
                                margin: 0.5cm;
                            }
                        }
                        
                        body {
                            font-family: 'Segoe UI', 'Tahoma', 'Geneva', 'Verdana', sans-serif;
                            font-size: 11px;
                            line-height: 1.4;
                            direction: rtl;
                            padding: 10px;
                            background: white;
                        }
                        
                        .print-header {
                            text-align: center;
                            padding: 10px 0;
                            border-bottom: 2px solid #1a365d;
                            margin-bottom: 15px;
                        }
                        
                        .print-header h1 {
                            font-size: 18px;
                            color: #1a365d;
                            margin-bottom: 5px;
                        }
                        
                        .print-header .store-name {
                            font-size: 16px;
                            font-weight: bold;
                            color: #1a365d;
                        }
                        
                        .print-header .store-phone {
                            font-size: 11px;
                            color: #666;
                        }
                        
                        .report-title {
                            font-size: 14px;
                            color: #333;
                            margin: 10px 0;
                            text-align: center;
                            font-weight: bold;
                        }
                        
                        .date-range {
                            font-size: 10px;
                            color: #666;
                            text-align: center;
                            margin-bottom: 10px;
                        }
                        
                        .report-table {
                            width: 100%;
                            border-collapse: collapse;
                            font-size: 10px;
                        }
                        
                        .report-table th {
                            background: #e0e0e0;
                            color: #333;
                            font-weight: bold;
                            padding: 8px 5px;
                            border: 1px solid #333;
                            border-bottom: 2px solid #333;
                            white-space: nowrap;
                        }
                        
                        .report-table td {
                            padding: 6px 5px;
                            border: 1px solid #ddd;
                            vertical-align: middle;
                        }
                        
                        .report-table tbody tr:hover {
                            background: none;
                        }
                        
                        .report-table .table-success {
                            background: #d4edda;
                            font-weight: bold;
                        }
                        
                        .report-table .table-warning {
                            background: #fff3cd;
                            font-weight: bold;
                        }
                        
                        .report-table .table-info {
                            background: #d1ecf1;
                        }
                        
                        .report-table .text-success {
                            color: #28a745;
                        }
                        
                        .report-table .text-danger {
                            color: #dc3545;
                        }
                        
                        .report-table .text-muted {
                            color: #6c757d;
                        }
                        
                        .report-table .fw-bold {
                            font-weight: bold;
                        }
                        
                        .badge {
                            display: inline-block;
                            padding: 2px 6px;
                            font-size: 9px;
                            font-weight: bold;
                            border-radius: 3px;
                        }
                        
                        .badge.bg-primary {
                            background: #1a365d;
                            color: white;
                        }
                        
                        .badge.bg-warning {
                            background: #d69e2e;
                            color: white;
                        }
                        
                        .badge.bg-success {
                            background: #38a169;
                            color: white;
                        }
                        
                        .badge.bg-danger {
                            background: #e53e3e;
                            color: white;
                        }
                        
                        .badge.bg-info {
                            background: #3182ce;
                            color: white;
                        }
                        
                        .print-footer {
                            text-align: center;
                            padding: 10px 0;
                            border-top: 1px solid #ddd;
                            margin-top: 15px;
                            font-size: 10px;
                            color: #999;
                        }
                        
                        .print-footer .timestamp {
                            font-size: 9px;
                            color: #666;
                        }
                        
                        /* Ensure table breaks properly across pages */
                        table {
                            page-break-inside: auto;
                        }
                        
                        tr {
                            page-break-inside: avoid;
                            page-break-after: auto;
                        }
                        
                        thead {
                            page-break-after: auto;
                        }
                        
                        tbody {
                            page-break-before: auto;
                        }
                        
                        /* Summary rows should stay with next page */
                        .table-success, .table-warning, .table-info {
                            page-break-inside: avoid;
                        }
                        
                        /* Empty message */
                        .no-data {
                            text-align: center;
                            padding: 20px;
                            color: #666;
                            font-style: italic;
                        }
                    </style>
                </head>
                <body>
                    <div class="print-header">
                        <div class="store-name">${storeName}</div>
                        <div class="store-phone">للتواصل: ${storePhone}</div>
                    </div>
                    
                    <div class="report-title">${reportTitle}</div>
                    <div class="date-range">الفترة: ${formatDateOnly(fromDate)} إلى ${formatDateOnly(toDate)}</div>
                    
                    <table class="report-table" id="print-table">
                        ${table.querySelector('thead').innerHTML}
                        <tbody>
                            ${table.querySelector('tbody').innerHTML}
                        </tbody>
                    </table>
                    
                    <div class="print-footer">
                        <div class="timestamp">تم طباعة التقرير في: ${formatDate(new Date().toISOString())}</div>
                    </div>
                    
                    <script>
                        window.onload = function() {
                            // Wait a bit for styles to apply
                            setTimeout(function() {
                                window.print();
                            }, 300);
                        };
                    </script>
                </body>
                </html>
            `;
            
            // Open print window
            const printWindow = window.open('', '_blank');
            if (!printWindow) {
                showToast('يرجى السماح بفتح نافذة الطباعة', 'warning');
                return;
            }
            
            printWindow.document.write(printContent);
            printWindow.document.close();
            
        } catch (error) {
            console.error('Print report error:', error);
            showToast('حدث خطأ أثناء طباعة التقرير', 'danger');
        }
    }

    // Load settings
    async function loadSettings() {
        try {
            document.getElementById('store-name').value = await AppDB.getSetting('store_name') || 'الاصيل فون';
            document.getElementById('store-address').value = await AppDB.getSetting('store_address') || '';
            document.getElementById('store-phone').value = await AppDB.getSetting('store_phone') || '';
            document.getElementById('min-stock-alert').value = await AppDB.getSetting('min_stock_alert') || '5';
            
            // Load users
            const users = await Auth.getAllUsers();
            const tbody = document.querySelector('#users-table tbody');
            tbody.innerHTML = '';
            
            users.forEach(user => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${user.username}</td>
                    <td>${user.role === 'admin' ? 'مدير' : 'كاشير'}</td>
                    <td>${formatDateOnly(user.created_at)}</td>
                    <td>
                        ${user.username !== 'admin' ? `
                        <button class="btn btn-sm btn-danger" onclick="App.deleteUser(${user.id})">
                            <i class="fas fa-trash"></i>
                        </button>
                        ` : '-'}
                    </td>
                `;
                tbody.appendChild(tr);
            });
        } catch (error) {
            console.error('Load settings error:', error);
        }
    }

    // Handle save settings - only allow admins
    async function handleSaveSettings(e) {
        e.preventDefault();
        
        if (!Auth.isAdmin()) {
            showToast('ليس لديك صلاحية لتعديل الإعدادات', 'warning');
            return;
        }
        
        try {
            await AppDB.setSetting('store_name', document.getElementById('store-name').value);
            await AppDB.setSetting('store_address', document.getElementById('store-address').value);
            await AppDB.setSetting('store_phone', document.getElementById('store-phone').value);
            await AppDB.setSetting('min_stock_alert', document.getElementById('min-stock-alert').value);
            
            showToast('تم حفظ الإعدادات بنجاح');
        } catch (error) {
            console.error('Save settings error:', error);
            showToast('حدث خطأ أثناء حفظ الإعدادات', 'danger');
        }
    }

    // Handle backup - only allow admins
    async function handleBackup() {
        if (!Auth.isAdmin()) {
            showToast('ليس لديك صلاحية لعمل نسخ احتياطية', 'warning');
            return;
        }
        
        try {
            const backup = await AppDB.backup();
            const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            
            const a = document.createElement('a');
            a.href = url;
            a.download = `alaseel-backup-${new Date().toISOString().split('T')[0]}.json`;
            a.click();
            
            URL.revokeObjectURL(url);
            showToast('تم تصدير النسخة الاحتياطية بنجاح');
        } catch (error) {
            console.error('Backup error:', error);
            showToast('حدث خطأ أثناء إنشاء النسخة الاحتياطية', 'danger');
        }
    }

    // Handle restore - only allow admins
    async function handleRestore(e) {
        if (!Auth.isAdmin()) {
            showToast('ليس لديك صلاحية لاستعادة البيانات', 'warning');
            e.target.value = '';
            return;
        }
        
        const file = e.target.files[0];
        if (!file) return;
        
        try {
            const text = await file.text();
            const backup = JSON.parse(text);
            
            await AppDB.restore(backup);
            showToast('تم استعادة البيانات بنجاح، جاري إعادة تحميل الصفحة...');
            
            setTimeout(() => {
                window.location.reload();
            }, 2000);
        } catch (error) {
            console.error('Restore error:', error);
            showToast('حدث خطأ أثناء استعادة البيانات', 'danger');
        }
        
        e.target.value = '';
    }

    // Apply user permissions - restrict non-admin users
    function applyUserPermissions() {
        const isAdminUser = Auth.isAdmin();
        
        // Hide edit/delete buttons for products if not admin
        document.querySelectorAll('#inventory-table .btn-danger').forEach(btn => {
            btn.style.display = isAdminUser ? 'inline-block' : 'none';
        });
        
        // Hide delete buttons for expenses if not admin
        document.querySelectorAll('#expenses-table .btn-danger').forEach(btn => {
            btn.style.display = isAdminUser ? 'inline-block' : 'none';
        });
        
        // Hide add product button for cashiers
        const addProductBtn = document.querySelector('#inventory-page .card-header .btn-primary');
        if (addProductBtn) {
            addProductBtn.style.display = isAdminUser ? 'inline-block' : 'none';
        }
        
        // Hide add expense button for cashiers
        const addExpenseBtn = document.querySelector('#expenses-page .card-header .btn-primary');
        if (addExpenseBtn) {
            addExpenseBtn.style.display = isAdminUser ? 'inline-block' : 'none';
        }
        
        // Hide export inventory button for cashiers
        const exportBtn = document.getElementById('export-inventory-btn');
        if (exportBtn) {
            exportBtn.style.display = isAdminUser ? 'inline-block' : 'none';
        }
        
        // Hide backup/restore in settings for cashiers
        document.querySelectorAll('#settings-page .card:last-child .btn').forEach(btn => {
            btn.style.display = isAdminUser ? 'inline-block' : 'none';
        });
    }

    // Setup forms
    function setupForms() {
        // Add product form - only allow admins
        document.getElementById('add-product-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            
            if (!Auth.isAdmin()) {
                showToast('ليس لديك صلاحية لإضافة منتجات', 'warning');
                return;
            }
            
            try {
                await AppDB.add('products', {
                    name: document.getElementById('product-name').value,
                    category: document.getElementById('product-category').value,
                    imei: document.getElementById('product-imei').value,
                    quantity: parseInt(document.getElementById('product-quantity').value),
                    cost_price: parseFloat(document.getElementById('product-cost').value),
                    sell_price_sar: parseFloat(document.getElementById('product-price-sar').value) || 0,
                    sell_price_yer: parseFloat(document.getElementById('product-price-yer').value) || 0,
                    notes: document.getElementById('product-notes').value
                });
                
                showToast('تم إضافة المنتج بنجاح');
                e.target.reset();
                bootstrap.Modal.getInstance(document.getElementById('add-product-modal')).hide();
                loadInventory();
            } catch (error) {
                console.error('Add product error:', error);
                showToast('حدث خطأ أثناء إضافة المنتج', 'danger');
            }
        });
        
        // IMEI field - handle Enter key for barcode scanner
        document.getElementById('product-imei').addEventListener('keypress', function(e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                document.getElementById('product-quantity').focus();
            }
        });
        
        // Edit product form - only allow admins
        document.getElementById('edit-product-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            
            if (!Auth.isAdmin()) {
                showToast('ليس لديك صلاحية لتعديل المنتجات', 'warning');
                return;
            }
            
            try {
                await AppDB.update('products', parseInt(document.getElementById('edit-product-id').value), {
                    name: document.getElementById('edit-product-name').value,
                    category: document.getElementById('edit-product-category').value,
                    imei: document.getElementById('edit-product-imei').value,
                    quantity: parseInt(document.getElementById('edit-product-quantity').value),
                    cost_price: parseFloat(document.getElementById('edit-product-cost').value),
                    sell_price_sar: parseFloat(document.getElementById('edit-product-price-sar').value) || 0,
                    sell_price_yer: parseFloat(document.getElementById('edit-product-price-yer').value) || 0,
                    notes: document.getElementById('edit-product-notes').value
                });
                
                showToast('تم تحديث المنتج بنجاح');
                bootstrap.Modal.getInstance(document.getElementById('edit-product-modal')).hide();
                loadInventory();
            } catch (error) {
                console.error('Update product error:', error);
                showToast('حدث خطأ أثناء تحديث المنتج', 'danger');
            }
        });
        
        // Edit IMEI field - handle Enter key for barcode scanner
        document.getElementById('edit-product-imei').addEventListener('keypress', function(e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                document.getElementById('edit-product-quantity').focus();
            }
        });
        
        // Add customer form
        document.getElementById('add-customer-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            
            try {
                await AppDB.add('customers', {
                    name: document.getElementById('customer-name-input').value,
                    phone: document.getElementById('customer-phone-input').value,
                    address: document.getElementById('customer-address').value
                });
                
                showToast('تم إضافة العميل بنجاح');
                e.target.reset();
                bootstrap.Modal.getInstance(document.getElementById('add-customer-modal')).hide();
                loadCustomers();
            } catch (error) {
                console.error('Add customer error:', error);
                showToast('حدث خطأ أثناء إضافة العميل', 'danger');
            }
        });
        
        // Add maintenance form
        document.getElementById('add-maintenance-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            
            try {
                const ticketNumber = await AppDB.generateTicketNumber();
                
                await AppDB.add('maintenance', {
                    ticket_number: ticketNumber,
                    customer_name: document.getElementById('maint-customer-name').value,
                    customer_phone: document.getElementById('maint-customer-phone').value,
                    device_type: document.getElementById('maint-device-type').value,
                    device_imei: document.getElementById('maint-device-imei').value,
                    problem: document.getElementById('maint-problem').value,
                    estimated_price: parseFloat(document.getElementById('maint-estimated-price').value) || 0,
                    currency: document.getElementById('maint-currency').value,
                    paid_amount: parseFloat(document.getElementById('maint-paid-amount').value) || 0,
                    payment_status: document.getElementById('maint-payment-status').value,
                    delivery_date: document.getElementById('maint-delivery-date').value,
                    status: 'pending'
                });
                
                showToast('تم استلام الجهاز بنجاح');
                e.target.reset();
                bootstrap.Modal.getInstance(document.getElementById('add-maintenance-modal')).hide();
                loadMaintenance();
            } catch (error) {
                console.error('Add maintenance error:', error);
                showToast('حدث خطأ أثناء استلام الجهاز', 'danger');
            }
        });
        
        // Add expense form - only allow admins
        document.getElementById('add-expense-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            
            if (!Auth.isAdmin()) {
                showToast('ليس لديك صلاحية لإضافة مصروفات', 'warning');
                return;
            }
            
            try {
                await AppDB.add('expenses', {
                    date: document.getElementById('expense-date').value,
                    type: document.getElementById('expense-type').value,
                    amount: parseFloat(document.getElementById('expense-amount').value),
                    currency: document.getElementById('expense-currency').value,
                    description: document.getElementById('expense-description').value
                });
                
                showToast('تم إضافة المصروف بنجاح');
                e.target.reset();
                bootstrap.Modal.getInstance(document.getElementById('add-expense-modal')).hide();
                loadExpenses();
            } catch (error) {
                console.error('Add expense error:', error);
                showToast('حدث خطأ أثناء إضافة المصروف', 'danger');
            }
        });
        
        // Add user form - only allow admins
        document.getElementById('add-user-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            
            if (!Auth.isAdmin()) {
                showToast('ليس لديك صلاحية لإضافة مستخدمين', 'warning');
                return;
            }
            
            const result = await Auth.addUser(
                document.getElementById('new-username').value,
                document.getElementById('new-password').value,
                document.getElementById('new-user-role').value
            );
            
            if (result.success) {
                showToast('تم إضافة المستخدم بنجاح');
                e.target.reset();
                bootstrap.Modal.getInstance(document.getElementById('add-user-modal')).hide();
                loadSettings();
            } else {
                showToast(result.message, 'danger');
            }
        });
        
        // Add payment button
        document.getElementById('add-payment-btn').addEventListener('click', addPayment);
        
        // Update maintenance status button
        document.getElementById('update-maint-status-btn').addEventListener('click', updateMaintenanceStatus);
        
        // Update maintenance payment button
        document.getElementById('update-maint-payment-btn').addEventListener('click', updateMaintenancePayment);
        
        // Print receipt button
        document.getElementById('print-receipt-btn').addEventListener('click', printReceipt);
        
        // Scan product IMEI button (Add Product)
        document.getElementById('scan-product-imei-btn').addEventListener('click', async function() {
            try {
                if (typeof cordova !== 'undefined' && cordova.plugins && cordova.plugins.barcodeScanner) {
                    cordova.plugins.barcodeScanner.scan(
                        function(result) {
                            document.getElementById('product-imei').value = result.text;
                            showToast('تم قراءة IMEI بنجاح');
                        },
                        function(error) {
                            showToast('فشل قراءة الباركود', 'warning');
                        }
                    );
                } else {
                    // Fallback for browser testing
                    const barcode = prompt('أدخل رقم IMEI أو الباركود:');
                    if (barcode) {
                        document.getElementById('product-imei').value = barcode;
                    }
                }
            } catch (error) {
                console.error('Barcode scan error:', error);
                showToast('حدث خطأ أثناء قراءة الباركود', 'danger');
            }
        });
        
        // Scan product IMEI button (Edit Product)
        document.getElementById('scan-edit-product-imei-btn').addEventListener('click', async function() {
            try {
                if (typeof cordova !== 'undefined' && cordova.plugins && cordova.plugins.barcodeScanner) {
                    cordova.plugins.barcodeScanner.scan(
                        function(result) {
                            document.getElementById('edit-product-imei').value = result.text;
                            showToast('تم قراءة IMEI بنجاح');
                        },
                        function(error) {
                            showToast('فشل قراءة الباركود', 'warning');
                        }
                    );
                } else {
                    // Fallback for browser testing
                    const barcode = prompt('أدخل رقم IMEI أو الباركود:');
                    if (barcode) {
                        document.getElementById('edit-product-imei').value = barcode;
                    }
                }
            } catch (error) {
                console.error('Barcode scan error:', error);
                showToast('حدث خطأ أثناء قراءة الباركود', 'danger');
            }
        });
    }

    // Public methods
    return {
        init,
        navigateToPage,
        updateCartQuantity,
        removeFromCart,
        editProduct: async function(id) {
            if (!Auth.isAdmin()) {
                showToast('ليس لديك صلاحية لتعديل المنتجات', 'warning');
                return;
            }
            
            const product = await AppDB.getById('products', id);
            if (!product) return;
            
            document.getElementById('edit-product-id').value = product.id;
            document.getElementById('edit-product-name').value = product.name;
            document.getElementById('edit-product-category').value = product.category;
            document.getElementById('edit-product-imei').value = product.imei;
            document.getElementById('edit-product-quantity').value = product.quantity;
            document.getElementById('edit-product-cost').value = product.cost_price;
            document.getElementById('edit-product-price-sar').value = product.sell_price_sar || 0;
            document.getElementById('edit-product-price-yer').value = product.sell_price_yer || 0;
            document.getElementById('edit-product-notes').value = product.notes || '';
            
            const modal = new bootstrap.Modal(document.getElementById('edit-product-modal'));
            modal.show();
        },
        deleteProduct: async function(id) {
            if (!Auth.isAdmin()) {
                showToast('ليس لديك صلاحية لحذف المنتجات', 'warning');
                return;
            }
            
            if (confirm('هل أنت متأكد من حذف هذا المنتج؟')) {
                try {
                    await AppDB.remove('products', id);
                    showToast('تم حذف المنتج بنجاح');
                    loadInventory();
                } catch (error) {
                    showToast('حدث خطأ أثناء حذف المنتج', 'danger');
                }
            }
        },
        viewCustomerDetails,
        showPaymentModal: function(customerId) {
            currentCustomerId = customerId;
            viewCustomerDetails(customerId);
        },
        viewMaintenanceDetails,
        deleteExpense: async function(id) {
            if (!Auth.isAdmin()) {
                showToast('ليس لديك صلاحية لحذف المصروفات', 'warning');
                return;
            }
            
            if (confirm('هل أنت متأكد من حذف هذا المصروف؟')) {
                try {
                    await AppDB.remove('expenses', id);
                    showToast('تم حذف المصروف بنجاح');
                    loadExpenses();
                } catch (error) {
                    showToast('حدث خطأ أثناء حذف المصروف', 'danger');
                }
            }
        },
        deleteUser: async function(id) {
            if (!Auth.isAdmin()) {
                showToast('ليس لديك صلاحية لحذف المستخدمين', 'warning');
                return;
            }
            
            if (confirm('هل أنت متأكد من حذف هذا المستخدم؟')) {
                const result = await Auth.deleteUser(id);
                if (result.success) {
                    showToast('تم حذف المستخدم بنجاح');
                    loadSettings();
                } else {
                    showToast(result.message, 'danger');
                }
            }
        },
        loadReturnsHistory
    };
})();

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', App.init);

// Make App globally available
window.App = App;
