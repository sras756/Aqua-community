export function buildOpenApiV1Spec(serverOrigin = 'http://localhost:3000') {
  return {
    openapi: '3.0.3',
    info: {
      title: 'Aqua Community REST API',
      version: '1.0.0',
      description:
        'Secure REST API v1 enabling authorized AI assistants and integrations to read and write articles, comments, and public user profiles on Aqua Community.',
    },
    servers: [
      {
        url: serverOrigin,
        description: 'Aqua Community API Server',
      },
    ],
    security: [{ BearerApiKey: [] }],
    components: {
      securitySchemes: {
        BearerApiKey: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'aq_live_<token>',
          description:
            'API key passed as `Authorization: Bearer aq_live_...`. Keys have either `read-only` or `read-write` scope.',
        },
      },
      schemas: {
        ErrorResponse: {
          type: 'object',
          properties: {
            error: { type: 'string' },
          },
          required: ['error'],
        },
        Pagination: {
          type: 'object',
          properties: {
            page: { type: 'integer', example: 1 },
            limit: { type: 'integer', example: 20 },
            total: { type: 'integer', example: 42 },
            totalPages: { type: 'integer', example: 3 },
          },
        },
        PublicUser: {
          type: 'object',
          properties: {
            uid: { type: 'string' },
            username: { type: 'string', nullable: true },
            displayName: { type: 'string' },
            bio: { type: 'string' },
            avatarUrl: { type: 'string' },
            coverUrl: { type: 'string' },
            reputation: { type: 'integer' },
            role: { type: 'string', enum: ['user', 'admin'] },
            isSuspended: { type: 'boolean' },
            achievements: { type: 'array', items: { type: 'string' } },
            socialLinks: { type: 'object', additionalProperties: { type: 'string' } },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
          },
        },
        Article: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            slug: { type: 'string' },
            title: { type: 'string' },
            body: { type: 'string' },
            tags: { type: 'array', items: { type: 'string' } },
            flair: { type: 'string' },
            status: { type: 'string', enum: ['published', 'draft', 'deleted'] },
            postType: { type: 'string' },
            isDeleted: { type: 'boolean' },
            community: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                slug: { type: 'string' },
                name: { type: 'string' },
                division: { type: 'string' },
                category: { type: 'string' },
              },
            },
            author: {
              type: 'object',
              properties: {
                uid: { type: 'string' },
                username: { type: 'string', nullable: true },
                displayName: { type: 'string' },
                avatarUrl: { type: 'string' },
                role: { type: 'string', enum: ['user', 'admin'] },
              },
            },
            score: { type: 'integer' },
            commentCount: { type: 'integer' },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
            editedAt: { type: 'string', format: 'date-time', nullable: true },
          },
        },
        CreateArticleRequest: {
          type: 'object',
          required: ['title', 'body'],
          properties: {
            title: { type: 'string', minLength: 3, maxLength: 200 },
            body: { type: 'string', minLength: 1, maxLength: 50000 },
            slug: { type: 'string', pattern: '^[a-zA-Z0-9-]+$' },
            tags: { type: 'array', items: { type: 'string' }, maxItems: 12 },
            flair: { type: 'string', maxLength: 40 },
            communitySlug: { type: 'string', maxLength: 40 },
            status: { type: 'string', enum: ['published', 'draft'], default: 'published' },
          },
        },
        UpdateArticleRequest: {
          type: 'object',
          properties: {
            title: { type: 'string', minLength: 3, maxLength: 200 },
            body: { type: 'string', minLength: 1, maxLength: 50000 },
            slug: { type: 'string', pattern: '^[a-zA-Z0-9-]+$' },
            tags: { type: 'array', items: { type: 'string' }, maxItems: 12 },
            flair: { type: 'string', maxLength: 40 },
            status: { type: 'string', enum: ['published', 'draft'] },
          },
        },
        Comment: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            articleId: { type: 'string' },
            parentId: { type: 'string', nullable: true },
            depth: { type: 'integer' },
            body: { type: 'string' },
            status: { type: 'string', enum: ['approved', 'hidden', 'deleted'] },
            isDeleted: { type: 'boolean' },
            author: {
              type: 'object',
              properties: {
                uid: { type: 'string' },
                username: { type: 'string', nullable: true },
                displayName: { type: 'string' },
                avatarUrl: { type: 'string' },
                role: { type: 'string', enum: ['user', 'admin'] },
              },
            },
            score: { type: 'integer' },
            replyCount: { type: 'integer' },
            createdAt: { type: 'string', format: 'date-time' },
            editedAt: { type: 'string', format: 'date-time', nullable: true },
          },
        },
        CreateCommentRequest: {
          type: 'object',
          required: ['articleId', 'body'],
          properties: {
            articleId: { type: 'string', description: 'Article ID or slug' },
            body: { type: 'string', minLength: 1, maxLength: 10000 },
            parentId: { type: 'string', nullable: true },
            status: { type: 'string', enum: ['approved', 'hidden'], default: 'approved' },
          },
        },
        ModerateCommentRequest: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['approve', 'hide', 'soft_delete'] },
            status: { type: 'string', enum: ['approved', 'hidden', 'deleted'] },
            body: { type: 'string', minLength: 1, maxLength: 10000 },
            reason: { type: 'string', maxLength: 300 },
          },
        },
        Community: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            slug: { type: 'string' },
            name: { type: 'string' },
            division: { type: 'string', enum: ['entertainment', 'technology'] },
            category: { type: 'string' },
            description: { type: 'string' },
            rules: { type: 'array', items: { type: 'string' } },
            joinPolicy: { type: 'string', enum: ['open', 'approval'] },
            ownerUid: { type: 'string' },
            memberCount: { type: 'integer' },
            postCount: { type: 'integer' },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
        Announcement: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            authorUid: { type: 'string' },
            title: { type: 'string' },
            body: { type: 'string' },
            isActive: { type: 'boolean' },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
        Project: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            ownerUid: { type: 'string' },
            title: { type: 'string' },
            tagline: { type: 'string' },
            description: { type: 'string' },
            techStack: { type: 'array', items: { type: 'string' } },
            category: { type: 'string' },
            status: { type: 'string' },
            githubUrl: { type: 'string' },
            demoUrl: { type: 'string' },
            score: { type: 'integer' },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
      },
    },
    paths: {
      '/api/v1/whoami': {
        get: {
          summary: 'Verify API key and inspect linked author & scope',
          description: 'Returns key metadata, scope, rate limit, and linked public author profile.',
          responses: {
            '200': { description: 'Authenticated API key metadata and public author profile' },
            '401': { description: 'Missing, invalid, revoked, or expired API key' },
          },
        },
      },
      '/api/v1/articles': {
        get: {
          summary: 'List articles',
          description: 'Lists articles with pagination, search, and filters. Excludes soft-deleted articles by default.',
          parameters: [
            { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 20, maximum: 100 } },
            { name: 'q', in: 'query', schema: { type: 'string' }, description: 'Search title, body, slug, and tags' },
            { name: 'author', in: 'query', schema: { type: 'string' }, description: 'Filter by author UID or username' },
            { name: 'tag', in: 'query', schema: { type: 'string' }, description: 'Filter by tag or flair' },
            { name: 'dateFrom', in: 'query', schema: { type: 'string', format: 'date-time' } },
            { name: 'dateTo', in: 'query', schema: { type: 'string', format: 'date-time' } },
            {
              name: 'status',
              in: 'query',
              schema: { type: 'string', enum: ['published', 'draft', 'all', 'deleted'], default: 'published' },
            },
            { name: 'includeDeleted', in: 'query', schema: { type: 'boolean', default: false } },
          ],
          responses: {
            '200': {
              description: 'Paginated article list',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      articles: { type: 'array', items: { $ref: '#/components/schemas/Article' } },
                      pagination: { $ref: '#/components/schemas/Pagination' },
                    },
                  },
                },
              },
            },
            '401': { description: 'Missing, invalid, or revoked API key', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
            '429': { description: 'Rate limit exceeded' },
          },
        },
        post: {
          summary: 'Create a new article',
          description: 'Requires `read-write` scope. Content is sanitized and logged to the write audit log.',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/CreateArticleRequest' },
              },
            },
          },
          responses: {
            '201': {
              description: 'Article created',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { article: { $ref: '#/components/schemas/Article' } },
                  },
                },
              },
            },
            '400': { description: 'Validation error' },
            '401': { description: 'Unauthorized' },
            '403': { description: 'Forbidden (read-only key)' },
          },
        },
      },
      '/api/v1/articles/{idOrSlug}': {
        get: {
          summary: 'Get a single article by ID or slug',
          description: 'Returns full article body, author, tags, and approved/visible comments.',
          parameters: [
            { name: 'idOrSlug', in: 'path', required: true, schema: { type: 'string' } },
          ],
          responses: {
            '200': {
              description: 'Article and approved comments',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      article: { $ref: '#/components/schemas/Article' },
                      comments: { type: 'array', items: { $ref: '#/components/schemas/Comment' } },
                    },
                  },
                },
              },
            },
            '404': { description: 'Article not found or soft-deleted' },
          },
        },
      },
      '/api/v1/articles/{id}': {
        patch: {
          summary: 'Partially update an existing article',
          description: 'Requires `read-write` scope.',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/UpdateArticleRequest' } },
            },
          },
          responses: {
            '200': { description: 'Article updated' },
            '400': { description: 'Validation error' },
            '403': { description: 'Forbidden (read-only key)' },
            '404': { description: 'Article not found' },
          },
        },
        put: {
          summary: 'Replace an existing article',
          description: 'Requires `read-write` scope.',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/CreateArticleRequest' } },
            },
          },
          responses: {
            '200': { description: 'Article updated' },
            '400': { description: 'Validation error' },
            '403': { description: 'Forbidden (read-only key)' },
            '404': { description: 'Article not found' },
          },
        },
        delete: {
          summary: 'Soft-delete or unpublish an article',
          description: 'Requires `read-write` scope. Soft-deletes by default; pass `?mode=unpublish` to revert to draft.',
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
            { name: 'mode', in: 'query', schema: { type: 'string', enum: ['soft_delete', 'unpublish'], default: 'soft_delete' } },
          ],
          responses: {
            '200': { description: 'Article soft-deleted or unpublished' },
            '403': { description: 'Forbidden (read-only key)' },
            '404': { description: 'Article not found' },
          },
        },
      },
      '/api/v1/comments': {
        get: {
          summary: 'List comments with filtering',
          parameters: [
            { name: 'articleId', in: 'query', schema: { type: 'string' } },
            { name: 'author', in: 'query', schema: { type: 'string' } },
            { name: 'status', in: 'query', schema: { type: 'string', enum: ['approved', 'hidden', 'deleted'] } },
            { name: 'q', in: 'query', schema: { type: 'string' } },
            { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 30, maximum: 100 } },
          ],
          responses: {
            '200': {
              description: 'Paginated comments list',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      comments: { type: 'array', items: { $ref: '#/components/schemas/Comment' } },
                      pagination: { $ref: '#/components/schemas/Pagination' },
                    },
                  },
                },
              },
            },
          },
        },
        post: {
          summary: 'Create a comment on an article',
          description: 'Requires `read-write` scope.',
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/CreateCommentRequest' } },
            },
          },
          responses: {
            '201': { description: 'Comment created' },
            '400': { description: 'Validation error' },
            '403': { description: 'Forbidden (read-only key)' },
            '404': { description: 'Target article not found' },
          },
        },
      },
      '/api/v1/comments/{id}': {
        patch: {
          summary: 'Moderate or update a comment',
          description: 'Requires `read-write` scope. Supports `approve`, `hide`, and `soft_delete` moderation actions.',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/ModerateCommentRequest' } },
            },
          },
          responses: {
            '200': { description: 'Comment updated/moderated' },
            '403': { description: 'Forbidden (read-only key)' },
            '404': { description: 'Comment not found' },
          },
        },
        delete: {
          summary: 'Soft-delete a comment',
          description: 'Requires `read-write` scope.',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            '200': { description: 'Comment soft-deleted' },
            '403': { description: 'Forbidden (read-only key)' },
            '404': { description: 'Comment not found' },
          },
        },
      },
      '/api/v1/users': {
        get: {
          summary: 'List users (public profile fields only)',
          description: 'Never exposes emails, tokens, password hashes, or private user preferences.',
          parameters: [
            { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 25, maximum: 100 } },
            { name: 'q', in: 'query', schema: { type: 'string' } },
            { name: 'role', in: 'query', schema: { type: 'string', enum: ['user', 'admin'] } },
          ],
          responses: {
            '200': {
              description: 'Paginated public user profiles',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      users: { type: 'array', items: { $ref: '#/components/schemas/PublicUser' } },
                      pagination: { $ref: '#/components/schemas/Pagination' },
                    },
                  },
                },
              },
            },
          },
        },
      },
      '/api/v1/users/{uidOrUsername}': {
        get: {
          summary: 'Get a single public user profile',
          parameters: [{ name: 'uidOrUsername', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            '200': {
              description: 'Public user profile',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { user: { $ref: '#/components/schemas/PublicUser' } },
                  },
                },
              },
            },
            '404': { description: 'User not found' },
          },
        },
        patch: {
          summary: 'Update public profile fields for the linked user',
          description: 'Requires `read-write` scope. Only updates displayName, bio, and socialLinks.',
          parameters: [{ name: 'uidOrUsername', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            '200': { description: 'Updated public user profile' },
            '403': { description: 'Forbidden (read-only key or unauthorized target user)' },
          },
        },
      },
      '/api/v1/communities': {
        get: {
          summary: 'List public communities',
          parameters: [
            { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 20, maximum: 100 } },
            { name: 'q', in: 'query', schema: { type: 'string' } },
            { name: 'division', in: 'query', schema: { type: 'string', enum: ['entertainment', 'technology'] } },
            { name: 'category', in: 'query', schema: { type: 'string' } },
          ],
          responses: { '200': { description: 'Paginated communities list' } },
        },
        post: {
          summary: 'Create a community',
          description: 'Requires `read-write` scope.',
          responses: {
            '201': { description: 'Community created' },
            '403': { description: 'Forbidden (read-only key)' },
          },
        },
      },
      '/api/v1/communities/{idOrSlug}': {
        get: {
          summary: 'Get a public community by ID or slug',
          parameters: [{ name: 'idOrSlug', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Community details' }, '404': { description: 'Not found' } },
        },
        patch: {
          summary: 'Update community metadata or rules',
          description: 'Requires `read-write` scope.',
          parameters: [{ name: 'idOrSlug', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Community updated' }, '403': { description: 'Forbidden' } },
        },
      },
      '/api/v1/announcements': {
        get: {
          summary: 'List site announcements',
          parameters: [
            { name: 'includeInactive', in: 'query', schema: { type: 'boolean', default: false } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 20 } },
          ],
          responses: { '200': { description: 'Announcements list' } },
        },
        post: {
          summary: 'Publish an announcement',
          description: 'Requires `read-write` scope.',
          responses: { '201': { description: 'Announcement created' }, '403': { description: 'Forbidden' } },
        },
      },
      '/api/v1/announcements/{id}': {
        patch: {
          summary: 'Update or toggle an announcement',
          description: 'Requires `read-write` scope.',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Announcement updated' } },
        },
        delete: {
          summary: 'Deactivate an announcement',
          description: 'Requires `read-write` scope.',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Announcement deactivated' } },
        },
      },
      '/api/v1/projects': {
        get: {
          summary: 'List showcase projects',
          parameters: [
            { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 20 } },
            { name: 'q', in: 'query', schema: { type: 'string' } },
            { name: 'category', in: 'query', schema: { type: 'string' } },
            { name: 'status', in: 'query', schema: { type: 'string' } },
          ],
          responses: { '200': { description: 'Paginated projects list' } },
        },
        post: {
          summary: 'Publish a showcase project',
          description: 'Requires `read-write` scope.',
          responses: { '201': { description: 'Project created' }, '403': { description: 'Forbidden' } },
        },
      },
      '/api/v1/projects/{id}': {
        get: {
          summary: 'Get a single showcase project',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Project details' }, '404': { description: 'Not found' } },
        },
        patch: {
          summary: 'Update a showcase project',
          description: 'Requires `read-write` scope.',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Project updated' }, '403': { description: 'Forbidden' } },
        },
      },
    },
  };
}
