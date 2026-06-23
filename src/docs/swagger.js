const swaggerDocument = {
  openapi: "3.0.0",
  info: {
    title: "E-commerce Order Management API",
    version: "1.0.0",
    description:
      "Express.js backend for an e-commerce/order management system with authentication, products, orders, Stripe checkout, webhooks, inventory, and admin tools.",
  },
  servers: [
    {
      url: "http://localhost:4000",
      description: "Local development server",
    },
  ],
  tags: [
    { name: "Health", description: "Server health checks" },
    { name: "Auth", description: "Authentication and user sessions" },
    { name: "Categories", description: "Product category management" },
    { name: "Products", description: "Product catalog management" },
    { name: "Orders", description: "Customer order endpoints" },
    { name: "Admin Orders", description: "Admin order management" },
    { name: "Inventory", description: "Admin inventory management" },
    { name: "Checkout", description: "Stripe checkout endpoints" },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
      },
    },
    schemas: {
      ErrorResponse: {
        type: "object",
        properties: {
          ok: { type: "boolean", example: false },
          error: { type: "string", example: "ValidationError" },
          message: { type: "string", example: "Validation failed" },
        },
      },
      User: {
        type: "object",
        properties: {
          id: { type: "integer", example: 1 },
          email: { type: "string", example: "customer@test.com" },
          role: { type: "string", example: "CUSTOMER" },
          created_at: { type: "string", example: "2026-01-01T10:00:00.000Z" },
        },
      },
      Category: {
        type: "object",
        properties: {
          id: { type: "integer", example: 1 },
          name: { type: "string", example: "Electronics" },
          created_at: { type: "string", example: "2026-01-01T10:00:00.000Z" },
        },
      },
      Product: {
        type: "object",
        properties: {
          id: { type: "integer", example: 1 },
          name: { type: "string", example: "iPhone 15" },
          description: { type: "string", example: "Apple smartphone" },
          price_cents: { type: "integer", example: 99900 },
          currency: { type: "string", example: "USD" },
          sku: { type: "string", example: "IPHONE-15" },
          stock_quantity: { type: "integer", example: 10 },
          is_active: { type: "boolean", example: true },
          category_id: { type: "integer", example: 1 },
          category_name: { type: "string", example: "Electronics" },
          created_at: { type: "string", example: "2026-01-01T10:00:00.000Z" },
          updated_at: { type: "string", example: "2026-01-01T10:00:00.000Z" },
        },
      },
      OrderItem: {
        type: "object",
        properties: {
          id: { type: "integer", example: 1 },
          product_id: { type: "integer", example: 1 },
          product_name: { type: "string", example: "iPhone 15" },
          product_sku: { type: "string", example: "IPHONE-15" },
          unit_price_cents: { type: "integer", example: 99900 },
          quantity: { type: "integer", example: 2 },
          line_total_cents: { type: "integer", example: 199800 },
        },
      },
      Order: {
        type: "object",
        properties: {
          id: { type: "integer", example: 1 },
          user_id: { type: "integer", example: 2 },
          customer_email: { type: "string", example: "customer@test.com" },
          status: { type: "string", example: "PENDING" },
          currency: { type: "string", example: "USD" },
          total_cents: { type: "integer", example: 199800 },
          inventory_released: { type: "boolean", example: false },
          items: {
            type: "array",
            items: { $ref: "#/components/schemas/OrderItem" },
          },
        },
      },
    },
  },
  paths: {
    "/health": {
      get: {
        tags: ["Health"],
        summary: "Check if the API is running",
        responses: {
          200: {
            description: "API is healthy",
          },
        },
      },
    },

    "/auth/register": {
      post: {
        tags: ["Auth"],
        summary: "Register a new customer",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email", "password"],
                properties: {
                  email: { type: "string", example: "customer@test.com" },
                  password: { type: "string", example: "12345678" },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "User registered successfully" },
          400: { description: "Validation error" },
          409: { description: "Email already in use" },
        },
      },
    },

    "/auth/login": {
      post: {
        tags: ["Auth"],
        summary: "Login user",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email", "password"],
                properties: {
                  email: { type: "string", example: "customer@test.com" },
                  password: { type: "string", example: "12345678" },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Login successful" },
          401: { description: "Invalid credentials" },
        },
      },
    },

    "/me": {
      get: {
        tags: ["Auth"],
        summary: "Get current logged-in user",
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: "Current user returned" },
          401: { description: "Missing or invalid token" },
        },
      },
    },

    "/categories": {
      get: {
        tags: ["Categories"],
        summary: "Get all categories",
        responses: {
          200: { description: "Categories returned" },
        },
      },
      post: {
        tags: ["Categories"],
        summary: "Create category",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name"],
                properties: {
                  name: { type: "string", example: "Electronics" },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Category created" },
          403: { description: "Admin or staff only" },
        },
      },
    },

    "/products": {
      get: {
        tags: ["Products"],
        summary: "Get products with pagination, search, and category filter",
        parameters: [
          {
            name: "page",
            in: "query",
            schema: { type: "integer", example: 1 },
          },
          {
            name: "limit",
            in: "query",
            schema: { type: "integer", example: 10 },
          },
          {
            name: "q",
            in: "query",
            schema: { type: "string", example: "iphone" },
          },
          {
            name: "categoryId",
            in: "query",
            schema: { type: "integer", example: 1 },
          },
        ],
        responses: {
          200: { description: "Products returned" },
        },
      },
      post: {
        tags: ["Products"],
        summary: "Create product",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name", "priceCents"],
                properties: {
                  name: { type: "string", example: "iPhone 15" },
                  description: { type: "string", example: "Apple smartphone" },
                  priceCents: { type: "integer", example: 99900 },
                  currency: { type: "string", example: "USD" },
                  sku: { type: "string", example: "IPHONE-15" },
                  categoryId: { type: "integer", example: 1 },
                  isActive: { type: "boolean", example: true },
                  stockQuantity: { type: "integer", example: 10 },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Product created" },
          403: { description: "Admin or staff only" },
          409: { description: "Duplicate SKU" },
        },
      },
    },

    "/orders": {
      post: {
        tags: ["Orders"],
        summary: "Create a pending order",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["items"],
                properties: {
                  items: {
                    type: "array",
                    items: {
                      type: "object",
                      required: ["productId", "quantity"],
                      properties: {
                        productId: { type: "integer", example: 1 },
                        quantity: { type: "integer", example: 2 },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Pending order created" },
          400: { description: "Invalid order or insufficient stock" },
          401: { description: "Unauthorized" },
        },
      },
    },

    "/orders/me": {
      get: {
        tags: ["Orders"],
        summary: "Get current user's orders",
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: "Orders returned" },
          401: { description: "Unauthorized" },
        },
      },
    },

    "/checkout/create-session": {
      post: {
        tags: ["Checkout"],
        summary: "Create Stripe checkout session for a pending order",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["orderId"],
                properties: {
                  orderId: { type: "integer", example: 1 },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Checkout URL returned" },
          400: { description: "Invalid order" },
          403: { description: "Forbidden" },
        },
      },
    },

    "/admin/orders": {
      get: {
        tags: ["Admin Orders"],
        summary: "Admin list all orders",
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: "Orders returned" },
          403: { description: "Admin/staff only" },
        },
      },
    },

    "/admin/orders/{id}/cancel": {
      patch: {
        tags: ["Admin Orders"],
        summary: "Cancel a pending order and release inventory",
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "integer", example: 1 },
          },
        ],
        requestBody: {
          required: false,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  reason: {
                    type: "string",
                    example: "Customer requested cancellation",
                  },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Order cancelled" },
          400: { description: "Only pending orders can be cancelled" },
          403: { description: "Admin/staff only" },
        },
      },
    },

    "/admin/orders/{id}/refund": {
      post: {
        tags: ["Admin Orders"],
        summary: "Refund a paid order and release inventory",
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "integer", example: 1 },
          },
        ],
        responses: {
          200: { description: "Order refunded" },
          400: { description: "Only paid orders can be refunded" },
          403: { description: "Admin/staff only" },
        },
      },
    },

    "/admin/inventory/products/{id}/adjust": {
      post: {
        tags: ["Inventory"],
        summary: "Adjust product inventory",
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "integer", example: 1 },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["quantityDelta"],
                properties: {
                  quantityDelta: { type: "integer", example: 10 },
                  reason: { type: "string", example: "New shipment" },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Inventory adjusted" },
          400: { description: "Invalid adjustment" },
          403: { description: "Admin/staff only" },
        },
      },
    },

    "/admin/inventory/movements": {
      get: {
        tags: ["Inventory"],
        summary: "List inventory movement history",
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: "Inventory movements returned" },
          403: { description: "Admin/staff only" },
        },
      },
    },
  },
};

module.exports = swaggerDocument;