describe("SceneFlow Landing, Multilingual Medallion, Signup & Onboarding E2E", () => {
  it("switches languages with RTL Arabic support, toggles annual pricing, and completes signup -> onboarding", () => {
    const uniqueEmail = `e2e_${Date.now()}@sceneflow.ai`;

    cy.visit("/");
    cy.contains("SceneFlow").should("be.visible");
    cy.contains("Turn One Brief Into High-Retention Videos").should("be.visible");

    // Ticket 03: Multilingual Medallion & RTL check
    cy.get('[data-testid="medallion-caption"]').should("have.attr", "dir", "ltr");
    cy.get('[data-testid="lang-btn-ar"]').click();
    cy.get('[data-testid="medallion-caption"]').should("have.attr", "dir", "rtl");
    cy.get('[data-testid="medallion-citation"]').should("be.visible");

    // Ticket 03: Pricing toggle check ($49 -> $39)
    cy.get('[data-testid="price-starter"]').should("contain", "$49");
    cy.get('[data-testid="billing-annual-toggle"]').click();
    cy.get('[data-testid="price-starter"]').should("contain", "$39");

    // Ticket 02: Signup -> Onboarding -> Dashboard
    cy.contains("Start Free Trial").first().click();
    cy.url().should("include", "/signup");
    cy.get('input[name="email"]').type(uniqueEmail);
    cy.get('input[name="password"]').type("SuperSecure123");
    cy.contains("Create Account").click();

    cy.url().should("include", "/onboarding");
    cy.get('input[name="workspaceName"]').clear().type("E2E Newsroom");
    cy.contains("Newsroom & Media").click();
    cy.contains("Launch Studio").click();

    cy.url().should("include", "/dashboard");
    cy.contains("SceneFlow Studio").should("be.visible");

    // Ticket 04 & 05: Navigate to Library Characters & Brand Kit
    cy.contains("Open Library Characters").click();
    cy.url().should("include", "/library/characters");
    cy.contains("Library — Characters & Multilingual Voices").should("be.visible");
    cy.contains("Back to Studio").click();

    cy.contains("Brand Kit & C2PA").click();
    cy.url().should("include", "/library/brand");
    cy.contains("Library — Brand Kit & C2PA Trust").should("be.visible");
  });
});
