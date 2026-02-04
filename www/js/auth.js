/**
 * Al-Aseel Phone Store Management System
 * Authentication Module
 */

const Auth = (function() {
    const CURRENT_USER_KEY = 'currentUser';
    let currentUser = null;

    // Initialize auth
    async function init() {
        const storedUser = localStorage.getItem(CURRENT_USER_KEY);
        if (storedUser) {
            currentUser = JSON.parse(storedUser);
            return true;
        }
        return false;
    }

    // Login
    async function login(username, password) {
        try {
            const users = await AppDB.getAll('users');
            const user = users.find(u => u.username === username);
            
            if (!user) {
                return { success: false, message: 'اسم المستخدم غير صحيح' };
            }
            
            if (user.password !== AppDB.hashPassword(password)) {
                return { success: false, message: 'كلمة المرور غير صحيحة' };
            }
            
            // Store user session
            currentUser = {
                id: user.id,
                username: user.username,
                role: user.role
            };
            
            localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(currentUser));
            
            return { success: true, user: currentUser };
        } catch (error) {
            console.error('Login error:', error);
            return { success: false, message: 'حدث خطأ أثناء تسجيل الدخول' };
        }
    }

    // Logout
    function logout() {
        currentUser = null;
        localStorage.removeItem(CURRENT_USER_KEY);
        window.location.reload();
    }

    // Check if logged in
    function isLoggedIn() {
        return currentUser !== null;
    }

    // Get current user
    function getCurrentUser() {
        return currentUser;
    }

    // Check if admin
    function isAdmin() {
        return currentUser?.role === 'admin';
    }

    // Check permission
    function hasPermission(permission) {
        if (!currentUser) return false;
        
        const permissions = {
            admin: ['all'],
            cashier: ['pos', 'inventory_view', 'maintenance_view', 'credit_view']
        };
        
        const userPermissions = permissions[currentUser.role] || [];
        return userPermissions.includes('all') || userPermissions.includes(permission);
    }

    // Change password
    async function changePassword(oldPassword, newPassword) {
        try {
            const users = await AppDB.getAll('users');
            const user = users.find(u => u.id === currentUser.id);
            
            if (user.password !== AppDB.hashPassword(oldPassword)) {
                return { success: false, message: 'كلمة المرور الحالية غير صحيحة' };
            }
            
            await AppDB.update('users', user.id, {
                password: AppDB.hashPassword(newPassword)
            });
            
            return { success: true, message: 'تم تغيير كلمة المرور بنجاح' };
        } catch (error) {
            console.error('Change password error:', error);
            return { success: false, message: 'حدث خطأ أثناء تغيير كلمة المرور' };
        }
    }

    // Add new user (admin only)
    async function addUser(username, password, role) {
        try {
            const users = await AppDB.getAll('users');
            
            if (users.find(u => u.username === username)) {
                return { success: false, message: 'اسم المستخدم موجود بالفعل' };
            }
            
            const user = await AppDB.add('users', {
                username,
                password: AppDB.hashPassword(password),
                role
            });
            
            return { success: true, message: 'تم إضافة المستخدم بنجاح', id: user };
        } catch (error) {
            console.error('Add user error:', error);
            return { success: false, message: 'حدث خطأ أثناء إضافة المستخدم' };
        }
    }

    // Update user (admin only)
    async function updateUser(userId, data) {
        try {
            await AppDB.update('users', userId, data);
            return { success: true, message: 'تم تحديث المستخدم بنجاح' };
        } catch (error) {
            console.error('Update user error:', error);
            return { success: false, message: 'حدث خطأ أثناء تحديث المستخدم' };
        }
    }

    // Delete user (admin only)
    async function deleteUser(userId) {
        try {
            const user = await AppDB.getById('users', userId);
            if (user.username === 'admin') {
                return { success: false, message: 'لا يمكن حذف المستخدم الافتراضي' };
            }
            
            await AppDB.remove('users', userId);
            return { success: true, message: 'تم حذف المستخدم بنجاح' };
        } catch (error) {
            console.error('Delete user error:', error);
            return { success: false, message: 'حدث خطأ أثناء حذف المستخدم' };
        }
    }

    // Get all users (admin only)
    async function getAllUsers() {
        try {
            return await AppDB.getAll('users');
        } catch (error) {
            console.error('Get users error:', error);
            return [];
        }
    }

    // Public API
    return {
        init,
        login,
        logout,
        isLoggedIn,
        getCurrentUser,
        isAdmin,
        hasPermission,
        changePassword,
        addUser,
        updateUser,
        deleteUser,
        getAllUsers
    };
})();

// Make available globally
window.Auth = Auth;
