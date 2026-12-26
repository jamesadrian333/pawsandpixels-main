<?php
/**
 * Swagger API Documentation
 * OpenAPI 3.0 specification for PAWS and Pixels API
 */

header('Content-Type: application/json');
require_once __DIR__ . '/settings-helper.php';

$swagger = [
  'openapi' => '3.0.0',
  'info' => [
    'title' => setting('siteName') . ' API',
    'description' => 'Pet GPS tracking application API documentation',
    'version' => '1.0.0'
  ],
  'servers' => [
    [
      'url' => 'http://localhost/pawsandpixels/api',
      'description' => 'Local development server'
    ]
  ],
  'tags' => [
    ['name' => 'Authentication', 'description' => 'User authentication endpoints'],
    ['name' => 'Pets', 'description' => 'Pet management endpoints']
  ],
  'paths' => [
    '/pets.php' => [
      'get' => [
        'tags' => ['Pets'],
        'summary' => 'Get all pets for authenticated user',
        'security' => [['BearerAuth' => []]],
        'responses' => [
          '200' => [
            'description' => 'List of pets',
            'content' => [
              'application/json' => [
                'schema' => [
                  'type' => 'object',
                  'properties' => [
                    'status' => ['type' => 'integer', 'example' => 200],
                    'data' => [
                      'type' => 'array',
                      'items' => ['$ref' => '#/components/schemas/Pet']
                    ]
                  ]
                ]
              ]
            ]
          ],
          '401' => ['$ref' => '#/components/responses/Unauthorized']
        ]
      ],
      'post' => [
        'tags' => ['Pets'],
        'summary' => 'Create a new pet',
        'security' => [['BearerAuth' => []]],
        'requestBody' => [
          'required' => true,
          'content' => [
            'application/json' => [
              'schema' => ['$ref' => '#/components/schemas/PetInput']
            ]
          ]
        ],
        'responses' => [
          '201' => [
            'description' => 'Pet created successfully',
            'content' => [
              'application/json' => [
                'schema' => [
                  'type' => 'object',
                  'properties' => [
                    'status' => ['type' => 'integer', 'example' => 201],
                    'message' => ['type' => 'string', 'example' => 'Pet created successfully'],
                    'data' => ['$ref' => '#/components/schemas/Pet']
                  ]
                ]
              ]
            ]
          ],
          '400' => ['$ref' => '#/components/responses/BadRequest'],
          '401' => ['$ref' => '#/components/responses/Unauthorized']
        ]
      ]
    ]
  ],
  'components' => [
    'securitySchemes' => [
      'BearerAuth' => [
        'type' => 'http',
        'scheme' => 'bearer',
        'bearerFormat' => 'JWT',
        'description' => 'JWT token obtained from user login'
      ]
    ],
    'schemas' => [
      'Pet' => [
        'type' => 'object',
        'properties' => [
          'id' => ['type' => 'integer', 'example' => 1],
          'name' => ['type' => 'string', 'example' => 'Max'],
          'type' => ['type' => 'string', 'example' => 'Dog'],
          'breed' => ['type' => 'string', 'example' => 'Golden Retriever'],
          'age' => ['type' => 'integer', 'example' => 3],
          'trackerId' => ['type' => 'string', 'example' => 'OIISRLCX'],
          'photo' => ['type' => 'string', 'nullable' => true],
          'isActive' => ['type' => 'integer', 'example' => 1],
          'ownerId' => ['type' => 'integer', 'example' => 1],
          'createdAt' => ['type' => 'string', 'format' => 'date-time'],
          'updatedAt' => ['type' => 'string', 'format' => 'date-time']
        ]
      ],
      'PetInput' => [
        'type' => 'object',
        'required' => ['name', 'type', 'trackerId'],
        'properties' => [
          'name' => ['type' => 'string', 'example' => 'Max'],
          'type' => ['type' => 'string', 'example' => 'Dog'],
          'breed' => ['type' => 'string', 'example' => 'Golden Retriever'],
          'dateOfBirth' => ['type' => 'string', 'format' => 'date'],
          'trackerId' => ['type' => 'string', 'example' => 'OIISRLCX'],
          'color' => ['type' => 'string', 'example' => 'Golden'],
          'weight' => ['type' => 'number', 'example' => 25.5],
          'medicalNotes' => ['type' => 'string'],
          'isMicrochipped' => ['type' => 'boolean'],
          'microchipNumber' => ['type' => 'string']
        ]
      ]
    ],
    'responses' => [
      'Unauthorized' => [
        'description' => 'Authentication required',
        'content' => [
          'application/json' => [
            'schema' => [
              'type' => 'object',
              'properties' => [
                'status' => ['type' => 'integer', 'example' => 401],
                'message' => ['type' => 'string', 'example' => 'Authentication required']
              ]
            ]
          ]
        ]
      ],
      'BadRequest' => [
        'description' => 'Bad request',
        'content' => [
          'application/json' => [
            'schema' => [
              'type' => 'object',
              'properties' => [
                'status' => ['type' => 'integer', 'example' => 400],
                'message' => ['type' => 'string']
              ]
            ]
          ]
        ]
      ]
    ]
  ]
];

echo json_encode($swagger, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
