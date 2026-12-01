const depEnv = Cypress.env('depEnv');
const username=Cypress.env('keycloakUsername');
const password=Cypress.env('keycloakPassword');

Cypress.Commands.add('waitForLoad', () => {
  const loaderTimeout = 60000;
  cy.get('.nprogress-busy', { timeout: loaderTimeout }).should('not.exist');
});

describe('Form Designer', () => {
    beforeEach(()=>{
    cy.on('uncaught:exception', (err, runnable) => {
      // Form.io throws an uncaught exception for missing projectid
      // Cypress catches it as undefined: undefined so we can't get the text
      console.log(err);
      return false;
    });
    cy.clearCookies();
    cy.clearLocalStorage();
    cy.window().then((win) => {
      win.sessionStorage.clear();
    });
    }); 
// Update manage form settings
    it('Login and call the existing form', () => {
    cy.viewport(1000, 1100);
    cy.waitForLoad();
    cy.visit(`/${depEnv}`); 
    cy.get('#logoutButton > .v-btn__content > span').should('not.exist');
    cy.get('#loginButton').click();
    cy.get('[data-test="idir"]').click();
    cy.get('#user').type(username);
    cy.get('#password').type(password);
    cy.get('.btn').click();
    cy.readFile('cypress/fixtures/formId.json').then(({ formId }) => {
    cy.visit(`/${depEnv}/form/manage?f=${formId}`);
    cy.wait(1000);
    //Share link verification
    cy.get('[data-cy=shareFormButton]').click();
    cy.get('p').contains('Copy the link below or download the QR code.').should('be.visible');
    cy.get('[data-cy="shareFormLinkButton"]')
    .should('have.attr', "href",`https://chefs-dev.apps.silver.devops.gov.bc.ca/${depEnv}/form/submit?f=${formId}`).should('exist');
    //Check link to open in new tab
    cy.get('.v-btn__content > .mdi-open-in-new').should('exist');
      //Check QR code generation
    cy.get('.v-col-1 > .v-btn > .v-btn__content > .mdi-download').should('exist');
    cy.get('.v-col-1 > .v-btn > .v-btn__content > .mdi-download').click();
    cy.wait(1000);
    const downloadsFolder=Cypress.config("downloadsFolder");
    const filePath = `${downloadsFolder}/qrcode.png`;
    cy.task('fileExists', filePath).then((exists) => {
      expect(exists).to.be.true; // Fails if the file doesn’t exist
    });
    //Check copy to clipboard
    cy.get('.mdi-content-copy').should('exist').click();
    //Close form sharing modal window
    cy.get('.v-card-actions > .v-btn').click();
    cy.wait(1000);
    })

    });  
    it('Checks Team mangement functionality', () => {
    cy.viewport(1000, 1800);
    cy.waitForLoad();
    //Go to Team Management
    cy.get('[data-test="canManageTeammembers"]').click();
    cy.get(".mdi-account-plus").click();
    //Search for a member to add
    cy.get(
      ".v-col > .v-input > .v-input__control > .v-field > .v-field__field > .v-field__input"
    ).click();
    cy.get('.v-col > .v-btn--variant-outlined > .v-btn__content > span').click();
    cy.wait(1000);
    //Manage column views
    cy.get(".mdi-view-column").click();
    cy.get("table").contains("td", "Reviewer").should("be.visible");
    cy.get("table").contains("td", "Approver").should("be.visible");
    cy.get(
      '[data-test="filter-table"] > .v-table__wrapper > table > tbody > :nth-child(1) > :nth-child(2)'
    ).click();
    cy.waitForLoad();
    //Column view management
    cy.get(".search").click();
    cy.get(".search").type("Designer");
    cy.get("table").contains("td", "Designer").should("be.visible");
    cy.get('[data-test="save-btn"] > .v-btn__content').click();
    cy.waitForLoad();
    cy.get('[data-test="OwnerRoleCheckbox"]').click();
    cy.wait(1000);
    cy.get(".v-alert__content")
      .contains("Can't remove the only owner.")
      .should("be.visible");
    //Email management functionality
    cy.get(".mdi-cog").click();
    cy.wait(2000);
    cy.get(".mdi-email").click();
    cy.wait(2000);
    cy.contains('label', 'Subject')
    .invoke('attr', 'for')
    .then((id) => {
    cy.get(`#${id}`).should("have.value", "{{ form.name }} Accepted")
    cy.get(`#${id}`).type("{selectall}{backspace}");
    cy.get("div")
        .contains("Please enter a Subject line for the email")
    .should("be.visible");
    cy.get(`#${id}`).type('Test subject')
    })
    cy.contains('label', /^Title$/)
    .invoke('attr', 'for')
    .should('exist')
    .then((id) => {
    cy.get(`#${id}`).should("have.value", "{{ form.name }} Accepted")
    cy.get(`#${id}`).should("have.value", "{{ form.name }} Accepted").type("{selectall}{backspace}");
    cy.get("div")
        .contains("Please enter a Title for the email")
        .should("be.visible");
    cy.get(`#${id}`).type('My title')
    })
    cy.contains('label', /^Body$/)
    .invoke('attr', 'for')
    .should('exist')
    .then((id) => {
    cy.get(`#${id}`).type("{selectall}{backspace}");
    cy.get(`#${id}`).should('be.visible').type('This is the body text')
    })
    cy.get(".v-form > .v-btn").should("be.enabled");
    cy.get(".v-form > .v-btn").click();
    });
    it('Checks Advanced Search functionality', () => {
    cy.viewport(1000, 1800);
    cy.waitForLoad();
    cy.readFile('cypress/fixtures/formId.json').then(({ formId }) => {
    const submissionsPath = `**/forms/${formId}/submissions`;
    const enterSearchTerm = (term) => {
      cy.contains('label', 'Search term').invoke('attr', 'for').then((id) => {
        cy.get(`#${id}`).clear().type(term);
      });
    };

    cy.visit(`/${depEnv}/form/manage?f=${formId}`);
    cy.get('.mdi-list-box-outline').click();
    cy.contains('button', 'Advanced Search').click();
    enterSearchTerm('Nancy');
    cy.get('.v-card-text > .v-select > .v-input__control > .v-field > .v-field__append-inner > .mdi-menu-down').click();
    cy.contains('.v-list-item', 'simpletextfield').click();
    cy.get('.v-card-text > .v-select > .v-input__control > .v-field > .v-field__append-inner').click();
    cy.intercept({ method: 'GET', pathname: submissionsPath, query: { searchEnabled: 'true' } }).as('searchSubmissions');
    cy.contains('button', 'Apply Search').click();
    cy.wait('@searchSubmissions').its('response.statusCode').should('eq', 200);
    cy.contains('.submissions-table tbody tr', 'Nancy').should('be.visible');

    cy.contains('button', 'Advanced Search').click();
    enterSearchTerm('No matching Cypress submission');
    cy.contains('button', 'Apply Search').click();
    cy.wait('@searchSubmissions').its('response.statusCode').should('eq', 200);
    cy.contains('.submissions-table tbody', 'There are no submissions for this form').should('be.visible');
    cy.contains('.submissions-table tbody tr', 'Nancy').should('not.exist');

    cy.intercept({ method: 'GET', pathname: submissionsPath, query: { searchEnabled: 'false' } }).as('clearSubmissionSearch');
    cy.contains('button', /^\s*clear\s*$/i).click();
    cy.wait('@clearSubmissionSearch').its('response.statusCode').should('eq', 200);
    cy.contains('.submissions-table tbody tr', 'Nancy').should('be.visible');
    });
    //Delete form after test run
    cy.get('.mdi-cog').click();
    cy.get(".mdi-delete").click();
    cy.get('[data-test="continue-btn-continue"]').click();
    });
});
