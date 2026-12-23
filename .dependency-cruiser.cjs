// Architecture dependency boundary rules enforcing strict 1-way layering.
// Core gameplay logic under src/core must remain independent of Vue, Pinia, Phaser, and UI.

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'core-no-phaser',
      comment: 'Core gameplay logic must not depend on Phaser rendering internals.',
      severity: 'error',
      from: {
        path: '^src/core',
      },
      to: {
        path: '(?:^|/)node_modules/phaser(?:$|/)',
      },
    },
    {
      name: 'core-no-three',
      comment: 'Core gameplay logic must not depend on Three.js rendering internals (Rule A2).',
      severity: 'error',
      from: {
        path: '^src/core',
      },
      to: {
        path: '(?:^|/)node_modules/three(?:$|/)',
      },
    },
    {
      name: 'core-no-supabase',
      comment: 'Core gameplay logic must remain isolated from Supabase client infrastructure.',
      severity: 'error',
      from: {
        path: '^src/core',
        pathNot: '\\.test\\.ts$',
      },
      to: {
        path: '(?:^|/)node_modules/@supabase(?:/|$)',
      },
    },
    {
      name: 'core-no-vue-pinia-or-ui',
      comment: 'Core gameplay logic must remain headlessly testable without Vue, Pinia, presentation, or services.',
      severity: 'error',
      from: {
        path: '^src/core',
        pathNot: '\\.test\\.ts$',
      },
      to: {
        path: '^(?:src/components|src/stores|src/game|src/presentation|src/services|src/App\\.vue)|(?:^|/)node_modules/(?:vue|pinia|vue-i18n)(?:$|/)',
      },
    },
    {
      name: 'foundation-is-bottom-layer',
      comment: 'Foundation contracts must never import domain systems, orchestration, or static data.',
      severity: 'error',
      from: {
        path: '^src/core/foundation',
      },
      to: {
        path: '^src/core/(?!foundation)|^src/data',
      },
    },
    {
      name: 'data-no-runtime-or-ui',
      comment: 'Static data definitions must not depend on orchestration, UI, stores, game, or services.',
      severity: 'error',
      from: {
        path: '^src/data',
      },
      to: {
        path: '^(?:src/components|src/stores|src/game|src/services|src/presentation|src/core/orchestration|src/App\\.vue)|(?:^|/)node_modules/(?:vue|pinia|phaser|three|vue-i18n)(?:$|/)',
      },
    },
    {
      name: 'core-no-circular',
      comment: 'Circular dependencies inside src/core runtime modules are forbidden.',
      severity: 'error',
      from: {
        path: '^src/core',
        pathNot: '\\.test\\.ts$',
      },
      to: {
        circular: true,
      },
    },
    {
      name: 'game-no-stores',
      comment: 'Phaser scenes and renderers must not import Pinia or stores.',
      severity: 'error',
      from: {
        path: '^src/game',
      },
      to: {
        path: '^src/stores|(?:^|/)node_modules/pinia(?:$|/)',
      },
    },
    {
      name: 'components-no-phaser',
      comment: 'Vue components and App.vue must mount Phaser via PhaserHost rather than importing Phaser directly.',
      severity: 'error',
      from: {
        path: '^(?:src/components|src/App\\.vue)',
      },
      to: {
        path: '(?:^|/)node_modules/phaser(?:$|/)|^src/game/world',
      },
    },
    {
      name: 'src-no-tools',
      comment: 'Production source must never import from internal dev tools.',
      severity: 'error',
      from: {
        path: '^src',
      },
      to: {
        path: '^tools/',
      },
    },
    {
      name: 'sect-modules-no-cross-import',
      comment: 'Isolated Martial Sect modules must never import sibling sect modules (Rule A13).',
      severity: 'error',
      from: {
        path: '^src/core/sect/modules/([^/]+)/',
      },
      to: {
        path: '^src/core/sect/modules/',
        pathNot: '^src/core/sect/modules/$1/',
      },
    },
    {
      name: 'components-domain-no-cross-import',
      comment: 'Domain presentation folders must remain isolated and only communicate via orchestration/common.',
      severity: 'error',
      from: {
        path: '^src/components/(progression|sect|equipment|natal-weapon|profession|jianghu|dungeon|multiplayer|breakthrough|homestead|convoy|onboarding)/',
        pathNot: '\\.test\\.ts$',
      },
      to: {
        path: '^src/components/(progression|sect|equipment|natal-weapon|profession|jianghu|dungeon|multiplayer|breakthrough|homestead|convoy|onboarding)/',
        pathNot: '^src/components/$1/',
      },
    },
  ],
  options: {
    doNotFollow: {
      path: 'node_modules',
    },
    tsPreCompilationDeps: true,
    tsConfig: {
      fileName: 'tsconfig.app.json',
    },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default'],
    },
  },
}
