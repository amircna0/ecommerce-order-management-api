# E-commerce Order Management API

A production-style Express.js backend for an e-commerce and order management system.

This project includes authentication, role-based admin access, product/catalog management, orders, Stripe Checkout integration, Stripe webhook handling, inventory management, admin order workflows, rate limiting, validation, and API documentation.

## Tech Stack

- Node.js
- Express.js
- PostgreSQL
- pg
- JWT authentication
- bcrypt password hashing
- Stripe Checkout
- Stripe Webhooks
- Zod validation
- Swagger/OpenAPI
- Pino request logging
- Express Rate Limit

## Core Features

### Authentication
- Customer registration
- Login/logout
- JWT access tokens
- Refresh token sessions
- HttpOnly refresh cookies
- Role-based access control

### Product Catalog
- Categories CRUD
- Products CRUD
- Search products
- Filter products by category
- Pagination
- Soft delete products

### Orders
- Create pending orders
- Product snapshot saved in order items
- Customer order history
- Admin order listing
- Order detail view

### Payments
- Stripe Checkout session creation
- Checkout session linked to internal order
- Stripe webhook endpoint
- Webhook signature verification
- Webhook idempotency table
- Paid order update flow

### Inventory
- Product stock quantity
- Admin stock adjustments
- Inventory movement history
- Stock reservation during order creation
- Stock release on cancellation/refund

### Security / DX
- Central error handler
- 404 handler
- Rate limiting
- Helmet security headers
- Safer CORS config
- Request logging
- OpenAPI documentation

## Getting Started

### 1. Install dependencies

```bash
npm install