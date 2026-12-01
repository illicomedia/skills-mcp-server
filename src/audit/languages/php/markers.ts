import { defineMarkers } from '../../project-marker.js';

export const PHP_MARKERS = defineMarkers({
  manifest: { files: ['composer.json'] },
  qaConfig: {
    files: [
      '.php-cs-fixer.dist.php',
      '.php-cs-fixer.php',
      'phpcs.xml',
      'phpcs.xml.dist',
      'scripts/qa.sh',
    ],
  },
  staticAnalysis: {
    files: ['phpstan.dist.neon', 'phpstan.neon', 'phpstan.neon.dist', 'psalm.xml'],
  },
  tests: { files: ['pest.php', 'phpunit.xml', 'phpunit.xml.dist'], dirs: ['test', 'tests'] },
  lockfile: { files: ['composer.lock'] },
});

/** Folders whose PHP files make a project PHP without composer.json ('.' is the project). */
export const PHP_SOURCES = Object.freeze({
  dirs: Object.freeze(['.', 'api', 'public/api', 'src', 'tests/php', 'website/public/api']),
  extension: '.php',
});
