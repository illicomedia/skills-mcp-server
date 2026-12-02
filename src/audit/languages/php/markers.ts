import { defineMarkers } from '../../project-marker.js';

export const PHP_MARKERS = defineMarkers({
  manifest: { files: ['composer.json'] },
  /** A PHP project: composer.json, or PHP files in the usual folders ('.' is the project). */
  project: {
    files: ['composer.json'],
    sources: {
      dirs: ['.', 'api', 'public/api', 'src', 'tests/php', 'website/public/api'],
      extension: '.php',
    },
  },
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
