describe("Ticket 14 — Automations & Zero-Friction Ingestion UI", () => {
  it("triggers an RSS/Webhook draft ingestion from /automations", () => {
    const email = `auto-e2e-${Date.now()}@sceneflow.ai`;
    cy.visit("/signup");
    cy.get('input[name="email"]').type(email);
    cy.get('input[name="password"]').type("StrongPassword123");
    cy.get('button[type="submit"]').click();

    cy.url().should("include", "/onboarding");
    cy.get('button[type="submit"]').click();
    cy.url().should("include", "/dashboard");

    cy.visit("/automations");
    cy.get('[data-testid="automation-source-select"]').select("webhook");
    cy.get('[data-testid="automation-external-id"]').type(`ext-${Date.now()}`);
    cy.get('[data-testid="automation-title"]').type("Automated Product Launch");
    cy.get('[data-testid="automation-brief"]').type("Hook from n8n! Detailed release notes.");
    cy.get('[data-testid="trigger-automation-btn"]').click();

    cy.get('[data-testid="automated-project-item"]').should("contain", "Automated Product Launch");
  });
});
