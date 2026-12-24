describe("Ticket 08 — A/B Hooks Lab Comparison UI", () => {
  it("opens A/B Hooks Lab from studio and renders 3 intro variants", () => {
    const email = `ab-hooks-e2e-${Date.now()}@sceneflow.ai`;
    cy.visit("/signup");
    cy.get('input[name="email"]').type(email);
    cy.get('input[name="password"]').type("StrongPassword123");
    cy.get('button[type="submit"]').click();

    cy.url().should("include", "/onboarding");
    cy.get('button[type="submit"]').click();
    cy.url().should("include", "/dashboard");

    cy.visit("/projects/new");
    cy.get('input[placeholder*="Project Title"]').type("E2E AB Hooks");
    cy.get("textarea").type("First hook! Main body content.");
    cy.get('button[type="submit"]').click();

    cy.contains("Open in Studio →").click();
    cy.contains("A/B Hooks Lab →").click();
    cy.url().should("include", "/ab-hooks");

    cy.get('[data-testid="hook-input-B"]').clear().type("Stop scrolling in 2 seconds!");
    cy.get('[data-testid="generate-ab-hooks-btn"]').click();

    cy.get('[data-testid="ab-variant-A"]').should("be.visible");
    cy.get('[data-testid="ab-variant-B"]').should("contain", "Stop scrolling in 2 seconds!");
    cy.get('[data-testid="ab-variant-C"]').should("be.visible");
  });
});
