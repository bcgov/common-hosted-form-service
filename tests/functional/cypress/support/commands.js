import 'cypress-file-upload';
import 'cypress-axe';

Cypress.Commands.add('checkA11yPage', () => {
  cy.get('body', { timeout: 10000 }).should('be.visible');
  cy.injectAxe();

  return cy.window({ log: false })
    .then({ timeout: 30000 }, (win) => win.axe.run(win.document))
    .then(({ violations }) => {
      if (violations.length) {
        Cypress.log({
          name: 'a11y violation summary',
          message: `${violations.length} accessibility violations detected`,
        });
        return cy.task('writeAxeReport', {
          results: { violations },
          filePath: 'axe-reports/report.json',
        });
      }
    });
});
