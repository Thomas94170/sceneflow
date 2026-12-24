describe("Ticket 07 — Dark-First Studio Editor & Render Flow", () => {
  it("creates a project, opens studio, edits segment text, toggles B-roll skip, and triggers render", () => {
    const email = `studio-e2e-${Date.now()}@sceneflow.ai`;
    cy.visit("/signup");
    cy.get('input[name="email"]').type(email);
    cy.get('input[name="password"]').type("StrongPassword123");
    cy.get('button[type="submit"]').click();

    cy.url().should("include", "/onboarding");
    cy.get('button[type="submit"]').click();
    cy.url().should("include", "/dashboard");

    cy.visit("/projects/new");
    cy.get('input[placeholder*="Project Title"]').type("E2E Studio Video");
    cy.get("textarea").type("Stop scrolling! Here is the full B-roll demo.");
    cy.get('button[type="submit"]').click();

    cy.contains("Open in Studio →").click();
    cy.url().should("include", "/edit");
    cy.get('[data-testid="remotion-preview"]').should("be.visible");

    cy.get("textarea").first().clear().type("Updated E2E hook!");
    cy.get('input[type="checkbox"]').last().check();
    cy.get('[data-testid="render-button"]').click();

    cy.get('[data-testid="render-output"]').should("contain", "renders/");
  });
});
