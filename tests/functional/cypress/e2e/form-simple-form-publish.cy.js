import "cypress-keycloak-commands";
import { formsettings } from "../support/login.js";

const depEnv = Cypress.env("depEnv");

Cypress.Commands.add("waitForLoad", () => {
  const loaderTimeout = 80000;

  cy.get(".nprogress-busy", { timeout: loaderTimeout }).should("not.exist");
});

describe("Form Designer", () => {
  let formId;

  before(() => {
    cy.clearCookies();
    cy.clearLocalStorage();
    cy.window().then((win) => {
      win.sessionStorage.clear();
    });
  });

  beforeEach(()=>{
      cy.on('uncaught:exception', (err, runnable) => {
        // Form.io throws an uncaught exception for missing projectid
        // Cypress catches it as undefined: undefined so we can't get the text
        console.log(err);
        return false;
      });
  });
  it("Visits the form settings page", () => {
    cy.viewport(1000, 1100);
    cy.waitForLoad();
    formsettings();
    cy.checkA11yPage();
  });
  it('Getting page ready', () => {
    cy.viewport(1000, 1100);
    cy.get("button").contains("Advanced Data").click();  
        
  });
  it("Checks Hidden component", () => {
    cy.viewport(1000, 1100);
    cy.wait(2000);
    cy.get("div.formio-builder-form").then(($el) => {
      const coords = $el[0].getBoundingClientRect();
      cy.get('span.btn').contains('Hidden')
      
      .trigger('mousedown', { which: 1}, { force: true })
      .trigger('mousemove', coords.x, -400, { force: true })
      .trigger('mouseup', { force: true });
      cy.get('input[name="data[label]"]').clear().type('Application');
      cy.get('.btn-success').click();
      cy.wait(2000);
  });
});
it('Checks Content', () => {

  cy.viewport(1000, 1800);
  cy.get('button').contains('Advanced Layout').click();
  cy.get('div.formio-builder-form').then($el => {
    const coords = $el[0].getBoundingClientRect();
    cy.get('span.btn').contains('Content')
    
    .trigger('mousedown', { which: 1}, { force: true })
    .trigger('mousemove', coords.x, -300, { force: true })
    //.trigger('mousemove', coords.y, -50, { force: true })
    .trigger('mouseup', { force: true });
    cy.waitForLoad();
    cy.get('.btn-success').click();
    });
  });
  it("Checks the well", () => {
    cy.viewport(1000, 1800);
    cy.waitForLoad();
    // using Advance Layout components
    cy.get("button").contains("Advanced Layout").click();

    cy.waitForLoad();
    cy.get("div.formio-builder-form").then(($el) => {
      const coords = $el[0].getBoundingClientRect();
      cy.get("span.btn")
        .contains("Well")

        .trigger("mousedown", { which: 1 }, { force: true })
        .trigger("mousemove", coords.x, -500, { force: true })
        //.trigger('mousemove', coords.y, -50, { force: true })
        .trigger("mouseup", { force: true });
      cy.wait(2000);
      cy.get('input[name="data[label]"]').clear().type('Application');
      cy.get('.btn-success').click();
});

});
it('Checks the Button', () => {
    cy.viewport(1000, 1800);
    cy.wait(2000);
    cy.get("button").contains("Advanced Fields").click();
    cy.get("button").contains("Advanced Fields").click();
    cy.waitForLoad();
    cy.get('div.formio-builder-form').then($el => {
        const coords = $el[0].getBoundingClientRect();
        cy.waitForLoad();
        cy.get('span.btn').contains('Button')
        .trigger('mousedown', { which: 1}, { force: true })
        .trigger('mousemove', coords.x, -700, { force: true })
        .trigger('mouseup', { force: true });
        cy.wait(2000);
        cy.get('input[name="data[label]"]').clear().type('Submit');
        cy.get('.btn-success').click();
    });
  });
  it("Checks the Survey", () => {
    cy.viewport(1000, 1800);
    cy.wait(2000);
    cy.get("button").contains("Advanced Fields").click();
    cy.get("button").contains("Advanced Fields").click();
    cy.waitForLoad();
    cy.get('div.formio-builder-form').then($el => {
        const coords = $el[0].getBoundingClientRect();
        cy.waitForLoad();
        cy.get('span.btn').contains('Survey')
        .trigger('mousedown', { which: 1}, { force: true })
        .trigger('mousemove', coords.x, -700, { force: true })
        .trigger('mouseup', { force: true });
        cy.wait(2000);
        cy.get(':nth-child(2) > .nav-link').click();
        cy.get('input[name="data[questions][0][label]"]').click();
        cy.get('input[name="data[questions][0][label]"]').type('Male');
        cy.get('button[ref="datagrid-questions-addRow"]').click();
        cy.get('input[name="data[questions][1][label]"]').click();
        cy.get('input[name="data[questions][1][label]"]').type('Female');
        cy.get('.btn-success').click();
    });
  });
  it("Checks the Signature", () => {
    cy.viewport(1000, 1800);
    cy.wait(2000);
    cy.get("button").contains("Advanced Fields").click();
    cy.get("button").contains("Advanced Fields").click();
    cy.waitForLoad();
    cy.get('div.formio-builder-form').then($el => {
        const coords = $el[0].getBoundingClientRect();
        cy.waitForLoad();
        cy.get('span.btn').contains('Signature')
        .trigger('mousedown', { which: 1}, { force: true })
        .trigger('mousemove', coords.x, -700, { force: true })
        .trigger('mouseup', { force: true });
        cy.wait(2000);
        cy.get('.btn-success').click();
    });
    cy.get('[data-cy="saveButton"]:visible').click();
    cy.location("search", { timeout: 30000 })
      .should((search) => {
        const params = new URLSearchParams(search);
        expect(params.get("svs"), "form save status").to.equal("Saved");
        expect(params.get("f"), "saved form ID").to.be.a("string").and.not.be.empty;
        expect(params.get("d"), "saved draft ID").to.be.a("string").and.not.be.empty;
      })
      .then((search) => {
        const params = new URLSearchParams(search);
        formId = params.get("f");
        cy.visit(`/${depEnv}/form/preview?f=${formId}&d=${params.get("d")}`);
      });
    cy.get(".v-skeleton-loader > .v-container").should("be.visible");
    cy.get(".card").should("be.visible");
    cy.get('button[name="data[simplebuttonadvanced1]"]').should("be.visible");
    cy.get("label").contains("Survey").should("be.visible");
    cy.get(".signature-pad-canvas").should("be.visible");
  });
  it("Validate Ministry list", () => {
    cy.viewport(1000, 1100);
    expect(formId, "form created by the designer tests").to.be.a("string").and.not.be.empty;
    cy.visit(`/${depEnv}/form/manage?f=${formId}`);
    cy.get('[data-test="canAllowEditFormSettings"]', { timeout: 30000 }).click();
    cy.contains('label[for]', /^Organization$/).invoke("attr", "for").then((inputId) => {
      cy.get(`input[id="${inputId}"]`).should("be.enabled").click();
    });
    cy.contains("Agriculture").should("exist");
    cy.contains("Attorney General").should("exist");
    cy.contains("Crown Agencies and Board Resourcing Office").should("exist");
    cy.contains("Crown Agencies Secretariat").should("exist");
    cy.contains("Compliance & Enforcement Collaborative").should("exist");
    cy.contains("Corporate Information and Records Management Office").should(
      "exist"
    );
    cy.contains("Citizens' Services and Technology").should("exist");
    cy.contains("Connected Services BC").should("exist");
    cy.contains("Education and Child Care").should("exist");
    cy.contains("Energy, Mines and Petroleum Resources").should("exist");
    cy.contains("Environment").should("exist");
    cy.contains("Francophone Affairs Program").should("exist");
    cy.contains("Finance").should("exist");
    cy.contains("Forests").should("exist");
    cy.contains("Government Communications and Public Engagement").should(
      "exist"
    );
    cy.contains("Government Chief Risk Office").should("exist");
    cy.contains("Government Security Office").should("exist");
    cy.contains("Local Government, Housing, Sport and Culture").should("exist");
    cy.contains("Health").should("exist");
    cy.contains("Intergovernmental Relations Secretariat").should("exist");
    cy.contains("Indigenous Relations and Reconciliation").should("exist");
    cy.contains("Economic Development and Tourism").should("exist");
    cy.contains("Children and Family Development").should("exist");
    cy.contains("Office of the Comptroller General").should("exist");
    cy.contains("Office of the Chief Information Officer").should("exist");
    cy.contains("Office of the Premier").should("exist");
    cy.contains("BC Public Service Agency").should("exist");
    cy.contains("Public Sector Employers' Council Secretariat").should("exist");
    cy.contains("Post-Secondary Education and Labour").should("exist");
    cy.contains("Public Safety and Solicitor General").should("exist");
    cy.contains("Provincial Treasury").should("exist");
    cy.contains("Social Development").should("exist");
    cy.contains("Treasury Board Staff").should("exist");
    cy.contains("Transportation and Infrastructure").should("exist");
    cy.contains("Water, Land and Natural Resource Operations").should("exist");
    cy.contains("Agriculture").click();
    //Update form settings
    cy.get('[data-test="canEditForm"]').click();
    //Publish the form
    cy.get(
      '[data-cy="formPublishedSwitch"] > .v-input__control > .v-selection-control > .v-label > span'
    ).click();
    cy.get("span").contains("Publish Version 1");
    cy.contains("Continue").should("be.visible");
    cy.contains("Continue").trigger("click");
    //Delete form after test run
    cy.get('[data-test="canRemoveForm"]').click();
    cy.get('[data-test="continue-btn-continue"]').click();
  });
  it("Validate admin tab", () => {
    cy.wait(5000);
    cy.get('[data-cy="admin"]').click({ force: true });
    cy.get('[value="developer"] > .v-btn__content').should("exist");
    cy.get('[value="forms"] > .v-btn__content').should("exist");
    cy.get('[value="users"] > .v-btn__content').should("exist");
    cy.get('[value="apis"] > .v-btn__content').should("exist");
    cy.get('[value="infoLinks"] > .v-btn__content').should("exist");
    cy.get('[value="dashboard"] > .v-btn__content').should("exist");
    cy.wait(2000);
    //Logout after test run
    cy.get('.mdi-logout').click();
  });
});
