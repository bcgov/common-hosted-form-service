import 'cypress-keycloak-commands';
import { formsettings } from '../support/login.js';

const depEnv = Cypress.env('depEnv');

Cypress.Commands.add('waitForLoad', () => {
  const loaderTimeout = 60000;
  cy.get('.nprogress-busy', { timeout: loaderTimeout }).should('not.exist');
});

describe('Form Designer', () => {
  let formId;

  beforeEach(()=>{
    
    cy.on('uncaught:exception', (err, runnable) => {
      // Form.io throws an uncaught exception for missing projectid
      // Cypress catches it as undefined: undefined so we can't get the text
      console.log(err);
      return false;
    });
  });
  it('Visits the form settings page', () => {
    
    cy.viewport(1000, 1100);
    cy.waitForLoad();
    formsettings();
    cy.checkA11yPage();
  });   
  it('Getting page', () => {
    
    cy.viewport(1000, 1100);
    cy.get('div.builder-components.drag-container.formio-builder-form', { timeout: 30000 }).should('be.visible');
    cy.get('button').contains('BC Government').click();
  }); 
// Publish a simple form with Simplebc Address component
 it('Checks Export/Import design functionality', () => {
    cy.viewport(1000, 1100);
    cy.get('div.formio-builder-form').then($el => {
      const coords = $el[0].getBoundingClientRect();
      cy.get('[data-key="simplebcaddress"]')
      .trigger('mousedown', { which: 1}, { force: true })
      .trigger('mousemove', coords.x, -550, { force: true })
      .trigger('mouseup', { force: true });
      cy.wait(2000);
      cy.get('.btn-success').click();
      cy.wait(2000);
    });
    //Upload Json file
    cy.get('.mdi-dots-vertical').click();
    cy.get(':nth-child(5) > .v-list-item__content > .d-flex > .v-btn > .v-btn__content').click();
    cy.get('input[type="file"]').selectFile('fixtures/test_schema.json', { force: true });
    cy.contains('div.formio-builder-form label', 'Select List').should('be.visible');
    cy.get('input[name="data[simplebcaddress]"]').should('not.exist'); 
    cy.get('.mdi-dots-vertical').click();
    cy.get(':nth-child(6) > .v-list-item__content > .d-flex > .v-btn').click();
    cy.wait(1000);
    //Verifies design downloads into download folder
    cy.get('.text-center > h4').then(($elem) => {
        const rem = $elem.text();
        //let arr = rem.split(':');
        //cy.log(arr);
        let remname = rem + "_schema.json";
        cy.wait(2000);
        const path = require("path");
        const downloadsFolder=Cypress.config("downloadsFolder");
        cy.readFile(path.join(downloadsFolder,remname))
          .its('components')
          .should((components) => {
            const select = components.find(({ key }) => key === 'simpleselect');
            expect(select, 'exported select component').to.include({ label: 'Select List' });
          });

    });
    cy.wait(1000);
    //Verify visibility of right side buttons on design page
    cy.get('.mdi-content-save').should('not.have.attr', 'disabled');
    cy.get('.mdi-dots-vertical').click();
    //Preview button disabled before form saving
    cy.get('[data-cy="previewRouterLink"] > .v-btn').should('have.attr', 'disabled');
    cy.get('[data-cy="previewRouterLink"] > .v-btn').trigger('mouseover', { force: true });
    cy.get('.v-overlay__content').contains('Save a version of the form to preview').should('exist');
    cy.get('[data-cy="publishRouterLink"] > .v-btn').trigger('mouseover', { force: true });
    cy.get('.v-overlay__content').contains('Insufficient permissions to publish form').should('exist');
    cy.get('[data-cy="undoButton"] > .v-btn').should('not.have.attr', 'disabled');
    cy.get('[data-cy="redoButton"] > .v-btn').should('have.attr', 'disabled');
    cy.get('.mdi-undo').click();
    cy.get('[data-cy="redoButton"] > .v-btn').should('not.have.attr', 'disabled');
    cy.get('[data-cy="redoButton"] > .v-btn').click();
    cy.wait(2000);
    //Verify  existence of page top/bottom move button
    cy.get('.mdi-arrow-up').should('not.exist');
    cy.get('.mdi-arrow-down').should('be.visible');  
    // Form saving
    cy.intercept('GET', '**/forms/*/drafts/*').as('reloadSavedDraft');
    cy.get('[data-cy="saveButton"]:visible button, button[data-cy="saveButton"]:visible').click();
    cy.location('search').should((search) => {
      const params = new URLSearchParams(search);
      expect(params.get('f'), 'saved form ID').to.be.ok;
      expect(params.get('d'), 'saved draft ID').to.be.ok;
    }).then((search) => {
      formId = new URLSearchParams(search).get('f');
    });
    cy.wait('@reloadSavedDraft').its('response.statusCode').should('eq', 200);
    cy.contains('div.formio-builder-form label', 'Select List').should('be.visible');
    cy.get('[data-cy="menuButton"]').click();
    //Preview button enabled
    cy.get('[data-cy="previewRouterLink"] > .v-btn').should('be.enabled').trigger('mouseover');
    cy.get('.v-overlay__content').contains('Click to Preview Form').should('exist');
    cy.window().then((win) => {
      cy.stub(win, 'open').as('openPreview');
    });
    cy.get('[data-cy="previewRouterLink"] > .v-btn').click();
    cy.get('@openPreview').should('have.been.calledOnce').then((openPreview) => {
      cy.visit(openPreview.firstCall.args[0]);
    });
    cy.waitForLoad();
    cy.contains('.formio-form label', 'Select List').should('be.visible');
  });
  it('Checks BCSC login settings on form Settings', () => {
    cy.viewport(1000, 1100);
    expect(formId, 'saved form ID').to.be.ok;
    cy.visit(`/${depEnv}/form/manage?f=${formId}`);
    cy.waitForLoad();
    //Publish the form
    cy.get('[data-cy="formPublishedSwitch"]').contains('Unpublished').click();
    cy.contains('Publish Version 1').should('be.visible');
    cy.get('[data-test="continue-btn-continue"]').click();
    cy.waitForLoad();
    cy.get('[data-test="canAllowEditFormSettings"]').click();
    cy.get('[data-test="userType"] > .v-input__control > .v-field > .v-field__field > .v-field__input').click();
    cy.contains('Log-in Required').click();
    cy.contains('BC Services Card').click();
    cy.waitForLoad();
    //Validate checkbox settings for BC SC card login on form settings page
    cy.get('[data-test="canSaveAndEditDraftsCheckbox"]').find('input[type="checkbox"]').should("be.enabled");
    cy.get('[data-test="canUpdateStatusOfFormCheckbox"]').find('input[type="checkbox"]').should('be.checked');
    cy.get('[data-test="showAssigneeInSubmissionsTableCheckbox"]').find('input[type="checkbox"]').should('be.checked');
    cy.get('[data-test="canScheduleFormSubmissionCheckbox"]').find('input[type="checkbox"]').should("be.enabled"); 
    cy.get('[data-test="canCopyExistingSubmissionCheckbox"]').find('input[type="checkbox"]').should("be.checked");
    cy.get('[data-test="canAllowEventSubscriptionCheckbox"]').find('input[type="checkbox"]').should("be.enabled"); 
    cy.get('[data-test="canSubmitterRevisionFormCheckbox"]').find('input[type="checkbox"]').should("be.enabled");
    cy.get('[data-test="canUploadDraftCheckbox"]').find('input[type="checkbox"]').should("be.enabled");
    cy.get('[data-test="canAllowWideFormLayoutCheckbox"]').find('input[type="checkbox"]').should('be.checked');
    cy.get('[data-test="enableTeamMemberDraftShare"]').find('input[type="checkbox"]').should("be.enabled");   
    cy.get('[data-test="canEditForm"]').click();
    cy.waitForLoad();
    //Delete form after test run
    cy.get('[data-test="canRemoveForm"]').click();
    cy.get('[data-test="continue-btn-continue"]').click();
    cy.get('.mdi-logout').click();
    
       
});

});
