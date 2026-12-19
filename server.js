
const express = require('express');
const mongoose = require('mongoose');
const path = require('path');

const app = express();
const PORT = 4000;

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve frontend from public folder
app.use(express.static(path.join(__dirname, 'public')));

// MongoDB Connection
mongoose.connect('mongodb://127.0.0.1:27017/food_db')
    .then(() => console.log('MongoDB Connected Successfully'))
    .catch(err => console.log('MongoDB Error:', err));

// ================= MODELS =================

// Menu Item Model
const MenuItem = mongoose.model('MenuItem', new mongoose.Schema({
    name: { type: String, required: true },
    category: { type: String, required: true },
    price: { type: Number, required: true },
    description: String,
    available: { type: Boolean, default: true }
}, { timestamps: true }));

// Customer Model
const Customer = mongoose.model('Customer', new mongoose.Schema({
    name: { type: String, required: true },
    email: { type: String, required: true },
    phone: String,
    address: String
}, { timestamps: true }));

// Order Model
const Order = mongoose.model('Order', new mongoose.Schema({
    customer: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Customer',
        required: true
    },
    items: [{
        menuItem: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'MenuItem'
        },
        name: String,
        price: Number,
        quantity: Number
    }],
    totalAmount: Number,
    status: {
        type: String,
        default: 'Pending'
    }
}, { timestamps: true }));

// ================= FRONTEND =================

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ================= MENU APIs =================

// Add Menu Item
app.post('/menu', async (req, res) => {
    try {
        const item = await MenuItem.create(req.body);
        res.status(201).json(item);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// Get Menu Items
app.get('/menu', async (req, res) => {
    try {
        const items = await MenuItem.find().sort({ createdAt: -1 });
        res.json(items);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Update Menu Item
app.patch('/menu/:id', async (req, res) => {
    try {
        const item = await MenuItem.findByIdAndUpdate(
            req.params.id,
            req.body,
            { new: true, runValidators: true }
        );

        if (!item) return res.status(404).json({ error: 'Item not found' });

        res.json(item);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// Delete Menu Item
app.delete('/menu/:id', async (req, res) => {
    try {
        const item = await MenuItem.findByIdAndDelete(req.params.id);

        if (!item) return res.status(404).json({ error: 'Item not found' });

        res.json({ message: 'Menu item deleted successfully' });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// ================= CUSTOMER APIs =================

// Add Customer
app.post('/customers', async (req, res) => {
    try {
        const customer = await Customer.create(req.body);
        res.status(201).json(customer);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// Get Customers
app.get('/customers', async (req, res) => {
    try {
        const customers = await Customer.find().sort({ createdAt: -1 });
        res.json(customers);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ================= ORDER APIs =================

// Place Order
app.post('/orders', async (req, res) => {
    try {
        const { customer, items } = req.body;

        if (!customer || !items || !items.length) {
            return res.status(400).json({
                error: 'Customer and order items are required'
            });
        }

        const orderItems = [];

        for (const entry of items) {
            const menuItem = await MenuItem.findById(entry.menuItem);

            if (!menuItem || !menuItem.available) {
                return res.status(400).json({
                    error: 'A selected menu item is unavailable'
                });
            }

            const quantity = Number(entry.quantity);

            if (!Number.isInteger(quantity) || quantity < 1) {
                return res.status(400).json({
                    error: 'Invalid item quantity'
                });
            }

            orderItems.push({
                menuItem: menuItem._id,
                name: menuItem.name,
                price: menuItem.price,
                quantity
            });
        }

        const totalAmount = orderItems.reduce(
            (total, item) => total + item.price * item.quantity,
            0
        );

        const order = await Order.create({
            customer,
            items: orderItems,
            totalAmount
        });

        res.status(201).json(order);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// Get All Orders
app.get('/orders', async (req, res) => {
    try {
        const orders = await Order.find()
            .populate('customer')
            .sort({ createdAt: -1 });

        res.json(orders);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Update Order Status
app.patch('/orders/:id/status', async (req, res) => {
    try {
        const allowedStatuses = [
            'Pending',
            'Preparing',
            'Delivered',
            'Cancelled'
        ];

        if (!allowedStatuses.includes(req.body.status)) {
            return res.status(400).json({ error: 'Invalid order status' });
        }

        const order = await Order.findByIdAndUpdate(
            req.params.id,
            { status: req.body.status },
            { new: true }
        );

        if (!order) return res.status(404).json({ error: 'Order not found' });

        res.json(order);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// ================= REPORT APIs =================

// Sales by Category
app.get('/reports/sales-by-category', async (req, res) => {
    try {
        const report = await Order.aggregate([
            { $unwind: '$items' },
            {
                $lookup: {
                    from: 'menuitems',
                    localField: 'items.menuItem',
                    foreignField: '_id',
                    as: 'menu'
                }
            },
            { $unwind: '$menu' },
            {
                $group: {
                    _id: '$menu.category',
                    totalSales: {
                        $sum: {
                            $multiply: ['$items.price', '$items.quantity']
                        }
                    },
                    totalQuantity: { $sum: '$items.quantity' }
                }
            },
            { $sort: { totalSales: -1 } }
        ]);

        res.json(report);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Top Customers
app.get('/reports/top-customers', async (req, res) => {
    try {
        const report = await Order.aggregate([
            {
                $group: {
                    _id: '$customer',
                    totalOrders: { $sum: 1 },
                    totalSpent: { $sum: '$totalAmount' }
                }
            },
            { $sort: { totalSpent: -1 } },
            { $limit: 5 },
            {
                $lookup: {
                    from: 'customers',
                    localField: '_id',
                    foreignField: '_id',
                    as: 'customer'
                }
            },
            { $unwind: '$customer' }
        ]);

        res.json(report);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Daily Revenue
app.get('/reports/daily-revenue', async (req, res) => {
    try {
        const report = await Order.aggregate([
            { $match: { status: { $ne: 'Cancelled' } } },
            {
                $group: {
                    _id: {
                        $dateToString: {
                            format: '%Y-%m-%d',
                            date: '$createdAt'
                        }
                    },
                    revenue: { $sum: '$totalAmount' },
                    orders: { $sum: 1 }
                }
            },
            { $sort: { _id: -1 } },
            { $limit: 7 }
        ]);

        res.json(report);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ================= START SERVER =================

mongoose.connection.once('open', () => {
    console.log('Database: food_db');

    app.listen(PORT, () => {
        console.log(`Server running at http://localhost:${PORT}`);
    });
});

mongoose.connection.on('error', err => {
    console.error('MongoDB connection error:', err);
});
