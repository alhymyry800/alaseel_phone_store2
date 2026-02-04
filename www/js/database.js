/**
 * Al-Aseel Phone Store Management System
 * Database Module - Using IndexedDB
 */

const AppDB = (function() {
    const DB_NAME = 'AlAseelPhoneDB';
    const DB_VERSION = 2;
    let db = null;
    let initPromise = null;
    let isInitialized = false;

    // Database Schema
    const schemas = {
        products: { keyPath: 'id', indexes: ['imei', 'category'] },
        customers: { keyPath: 'id', indexes: ['phone'] },
        sales: { keyPath: 'id', indexes: ['invoice_number', 'customer_id', 'created_at'] },
        credit_payments: { keyPath: 'id', indexes: ['customer_id', 'sale_id'] },
        maintenance: { keyPath: 'id', indexes: ['ticket_number', 'status'] },
        expenses: { keyPath: 'id', indexes: ['date', 'type'] },
        returns: { keyPath: 'id', indexes: ['returned_product_id', 'exchange_product_id', 'created_at'] },
        users: { keyPath: 'id', indexes: ['username'] },
        settings: { keyPath: 'id', indexes: ['key'] }
    };

    // Initialize Database
    function init() {
        // Return existing promise if already initializing
        if (initPromise) {
            return initPromise;
        }

        if (isInitialized && db) {
            return Promise.resolve(db);
        }

        initPromise = new Promise((resolve, reject) => {
            if (!window.indexedDB) {
                reject(new Error('IndexedDB is not supported in this browser'));
                return;
            }

            // Close any existing connection first
            if (db) {
                try {
                    db.close();
                } catch (e) {}
                db = null;
            }

            const request = indexedDB.open(DB_NAME, DB_VERSION);

            request.onerror = (event) => {
                console.error('Database error:', event.target.error);
                initPromise = null;
                reject(event.target.error);
            };

            request.onsuccess = (event) => {
                db = event.target.result;
                isInitialized = true;
                initPromise = null;
                
                // Handle connection errors
                db.onerror = (event) => {
                    console.error('Database connection error:', event.target.error);
                };

                console.log('Database initialized successfully');
                resolve(db);
            };

            request.onupgradeneeded = (event) => {
                const database = event.target.result;
                
                try {
                    // Create tables
                    for (const [tableName, schema] of Object.entries(schemas)) {
                        if (!database.objectStoreNames.contains(tableName)) {
                            const store = database.createObjectStore(tableName, {
                                keyPath: 'id',
                                autoIncrement: true
                            });
                            
                            // Create indexes
                            if (schema.indexes) {
                                schema.indexes.forEach(indexName => {
                                    store.createIndex(indexName, indexName, { unique: indexName === 'imei' || indexName === 'phone' || indexName === 'invoice_number' || indexName === 'ticket_number' || indexName === 'username' });
                                });
                            }
                            
                            console.log(`Table ${tableName} created`);
                        }
                    }
                } catch (error) {
                    console.error('Error creating tables:', error);
                }
            };

            request.onblocked = (event) => {
                console.warn('Database blocked, waiting for other connections to close');
            };
        });

        return initPromise;
    }

    // Initialize with default data
    async function initWithDefaults() {
        try {
            console.log('Starting database initialization...');
            const database = await init();
            console.log('Database initialized, checking for admin user...');
            
            // Check if admin user exists
            const tx = database.transaction('users', 'readonly');
            const store = tx.objectStore('users');
            const adminCheck = await new Promise((resolve, reject) => {
                const request = store.getAll();
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(request.error);
            });
            console.log('Existing users:', adminCheck.length);

            if (adminCheck.length === 0) {
                console.log('Creating admin user...');
                // Add default admin user
                const txWrite = database.transaction('users', 'readwrite');
                const storeWrite = txWrite.objectStore('users');
                
                await new Promise((resolve, reject) => {
                    // Set up event handlers FIRST, then perform operation
                    txWrite.oncomplete = () => {
                        console.log('Admin user created successfully');
                        resolve();
                    };
                    txWrite.onerror = (e) => {
                        console.error('Transaction error:', e);
                        reject(e.target.error || new Error('Transaction failed'));
                    };
                    
                    // Perform the add operation
                    storeWrite.add({
                        username: 'admin',
                        password: hashPassword('admin123'),
                        role: 'admin',
                        created_at: new Date().toISOString()
                    });
                    console.log('Admin user add operation initiated');
                });

                // Add default settings - use a separate transaction
                console.log('Creating default settings...');
                const txSettings = database.transaction('settings', 'readwrite');
                const settingsStore = txSettings.objectStore('settings');
                
                await new Promise((resolve, reject) => {
                    // Set up event handlers FIRST, then perform operations
                    txSettings.oncomplete = () => {
                        console.log('Settings created successfully');
                        resolve();
                    };
                    txSettings.onerror = (e) => {
                        console.error('Settings transaction error:', e);
                        reject(e.target.error || new Error('Transaction failed'));
                    };
                    
                    // Perform add operations
                    settingsStore.add({ key: 'store_name', value: 'الاصيل فون' });
                    settingsStore.add({ key: 'store_address', value: '' });
                    settingsStore.add({ key: 'store_phone', value: '' });
                    settingsStore.add({ key: 'min_stock_alert', value: '5' });
                    settingsStore.add({ key: 'tax_rate', value: '0' });
                    console.log('Settings add operations initiated');
                });
            }

            console.log('Database initialization complete');
            return database;
        } catch (error) {
            console.error('Init with defaults error:', error);
            throw error;
        }
    }

    // Simple password hashing
    function hashPassword(password) {
        let hash = 0;
        for (let i = 0; i < password.length; i++) {
            const char = password.charCodeAt(i);
            hash = ((hash << 5) - hash) + char;
            hash = hash & hash;
        }
        return hash.toString(16);
    }

    // Generic CRUD operations
    async function add(tableName, data) {
        const database = await init();
        
        return new Promise((resolve, reject) => {
            const transaction = database.transaction([tableName], 'readwrite');
            const store = transaction.objectStore(tableName);
            
            data.created_at = new Date().toISOString();
            data.updated_at = new Date().toISOString();
            
            const request = store.add(data);
            
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async function update(tableName, id, data) {
        const database = await init();
        
        return new Promise(async (resolve, reject) => {
            const transaction = database.transaction([tableName], 'readwrite');
            const store = transaction.objectStore(tableName);
            
            // First get the existing record to preserve all fields
            const existingRequest = store.get(id);
            
            existingRequest.onsuccess = () => {
                const existingData = existingRequest.result || {};
                
                // Merge existing data with new data, preserving all fields
                const mergedData = {
                    ...existingData,
                    ...data,
                    id: id,
                    updated_at: new Date().toISOString()
                };
                
                const putRequest = store.put(mergedData);
                putRequest.onsuccess = () => resolve(putRequest.result);
                putRequest.onerror = () => reject(putRequest.error);
            };
            
            existingRequest.onerror = () => reject(existingRequest.error);
        });
    }

    async function remove(tableName, id) {
        const database = await init();
        
        return new Promise((resolve, reject) => {
            const transaction = database.transaction([tableName], 'readwrite');
            const store = transaction.objectStore(tableName);
            
            const request = store.delete(id);
            
            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        });
    }

    async function getById(tableName, id) {
        const database = await init();
        
        return new Promise((resolve, reject) => {
            const transaction = database.transaction([tableName], 'readonly');
            const store = transaction.objectStore(tableName);
            
            const request = store.get(id);
            
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async function getAll(tableName, options = {}) {
        const database = await init();
        
        return new Promise((resolve, reject) => {
            const transaction = database.transaction([tableName], 'readonly');
            const store = transaction.objectStore(tableName);
            const request = store.getAll();
            
            request.onsuccess = () => {
                let results = request.result || [];
                
                // Apply filters if provided
                if (options.filter && typeof options.filter === 'function') {
                    results = results.filter(options.filter);
                }
                
                // Apply sorting if provided
                if (options.sortBy) {
                    results.sort((a, b) => {
                        const aVal = a[options.sortBy];
                        const bVal = b[options.sortBy];
                        if (options.sortOrder === 'desc') {
                            return bVal > aVal ? 1 : -1;
                        }
                        return aVal > bVal ? 1 : -1;
                    });
                }
                
                // Apply limit if provided
                if (options.limit) {
                    results = results.slice(0, options.limit);
                }
                
                resolve(results);
            };
            request.onerror = () => reject(request.error);
        });
    }

    async function query(tableName, indexName, value) {
        const database = await init();
        
        return new Promise((resolve, reject) => {
            const transaction = database.transaction([tableName], 'readonly');
            const store = transaction.objectStore(tableName);
            
            // Check if index exists
            if (!store.indexNames.contains(indexName)) {
                resolve(null);
                return;
            }
            
            const index = store.index(indexName);
            const request = index.get(value);
            
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async function queryAll(tableName, indexName, value) {
        const database = await init();
        
        return new Promise((resolve, reject) => {
            const transaction = database.transaction([tableName], 'readonly');
            const store = transaction.objectStore(tableName);
            
            // Check if index exists
            if (!store.indexNames.contains(indexName)) {
                resolve([]);
                return;
            }
            
            const index = store.index(indexName);
            const request = index.getAll(value);
            
            request.onsuccess = () => resolve(request.result || []);
            request.onerror = () => reject(request.error);
        });
    }

    // Custom query with filters
    async function where(tableName, conditions) {
        const results = await getAll(tableName);
        
        // Apply multiple conditions
        for (const [key, value] of Object.entries(conditions)) {
            if (typeof value === 'function') {
                // eslint-disable-next-line no-unused-vars
                results.filter(value);
            } else {
                const filtered = results.filter(item => item[key] === value);
                filtered.length = results.length; // Update in place
            }
        }
        
        return results;
    }

    // Get total count
    async function count(tableName) {
        const results = await getAll(tableName);
        return results.length;
    }

    // Get sum of a field
    async function sum(tableName, fieldName, conditions = {}) {
        let results = await getAll(tableName);
        
        // Apply conditions if provided
        if (Object.keys(conditions).length > 0) {
            for (const [key, value] of Object.entries(conditions)) {
                results = results.filter(item => item[key] === value);
            }
        }
        
        return results.reduce((sum, item) => sum + (item[fieldName] || 0), 0);
    }

    // Get data by date range
    async function getByDateRange(tableName, fieldName, startDate, endDate) {
        const results = await getAll(tableName);
        
        const start = new Date(startDate);
        const end = new Date(endDate);
        
        return results.filter(item => {
            const itemDate = new Date(item[fieldName]);
            return itemDate >= start && itemDate <= end;
        });
    }

    // Backup database
    async function backup() {
        const backup = {};
        
        for (const tableName of Object.keys(schemas)) {
            backup[tableName] = await getAll(tableName);
        }
        
        // Add timestamp
        backup._backupDate = new Date().toISOString();
        backup._version = DB_VERSION;
        
        return backup;
    }

    // Restore database from backup
    async function restore(backupData) {
        // Delete existing database
        return new Promise((resolve, reject) => {
            const deleteRequest = indexedDB.deleteDatabase(DB_NAME);
            
            deleteRequest.onsuccess = async () => {
                isInitialized = false;
                db = null;
                initPromise = null;
                
                try {
                    // Reinitialize and restore
                    await initWithDefaults();
                    const database = await init();
                    
                    // Restore each table
                    for (const [tableName, data] of Object.entries(backupData)) {
                        if (tableName.startsWith('_')) continue;
                        
                        const transaction = database.transaction([tableName], 'readwrite');
                        const store = transaction.objectStore(tableName);
                        
                        for (const item of data) {
                            delete item.id;
                            store.add(item);
                        }
                    }
                    
                    resolve();
                } catch (error) {
                    reject(error);
                }
            };
            
            deleteRequest.onerror = () => reject(deleteRequest.error);
            
            deleteRequest.onblocked = () => {
                console.warn('Database restore blocked, please close other tabs');
            };
        });
    }

    // Clear all data
    async function clearAll() {
        for (const tableName of Object.keys(schemas)) {
            const results = await getAll(tableName);
            for (const item of results) {
                await remove(tableName, item.id);
            }
        }
    }

    // Settings helpers
    async function getSetting(key) {
        const settings = await getAll('settings');
        const setting = settings.find(s => s.key === key);
        return setting?.value || null;
    }

    async function setSetting(key, value) {
        const settings = await getAll('settings');
        const existing = settings.find(s => s.key === key);
        
        if (existing) {
            return update('settings', existing.id, { key, value });
        } else {
            return add('settings', { key, value });
        }
    }

    // Generate invoice number
    async function generateInvoiceNumber() {
        const sales = await getAll('sales', { sortBy: 'id', sortOrder: 'desc', limit: 1 });
        const today = new Date().toISOString().split('T')[0].replace(/-/g, '');
        
        let sequence = 1;
        if (sales.length > 0) {
            const lastInvoice = sales[0].invoice_number;
            const lastDate = lastInvoice.substring(3, 11);
            if (lastDate === today) {
                sequence = parseInt(lastInvoice.substring(11)) + 1;
            }
        }
        
        return `INV${today}${String(sequence).padStart(4, '0')}`;
    }

    // Generate ticket number
    async function generateTicketNumber() {
        const tickets = await getAll('maintenance', { sortBy: 'id', sortOrder: 'desc', limit: 1 });
        const today = new Date().toISOString().split('T')[0].replace(/-/g, '');
        
        let sequence = 1;
        if (tickets.length > 0) {
            const lastTicket = tickets[0].ticket_number;
            const lastDate = lastTicket.substring(3, 11);
            if (lastDate === today) {
                sequence = parseInt(lastTicket.substring(11)) + 1;
            }
        }
        
        return `TKT${today}${String(sequence).padStart(4, '0')}`;
    }

    // Public API
    return {
        init,
        initWithDefaults,
        add,
        update,
        remove,
        getById,
        getAll,
        query,
        queryAll,
        where,
        count,
        sum,
        getByDateRange,
        backup,
        restore,
        clearAll,
        getSetting,
        setSetting,
        generateInvoiceNumber,
        generateTicketNumber,
        hashPassword
    };
})();

// Make available globally
window.AppDB = AppDB;
