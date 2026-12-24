describe("Ticket 08b — Studio Medallion PiP Controls", () => {
  it("configures avatar medallion shape, position, and size in Studio preview", () => {
    const email = `pip-e2e-${Date.now()}@sceneflow.ai`;
    cy.visit("/signup");
    cy.get('input[name="email"]').type(email);
    cy.get('input[name="password"]').type("StrongPassword123");
    cy.get('button[type="submit"]').click();

    cy.url().should("include", "/onboarding");
    cy.get('button[type="submit"]').click();
    cy.url().should("include", "/dashboard");

    cy.visit("/projects/new");
    cy.get('input[placeholder*="Project Title"]').type("E2E Medallion Project");
    cy.get("textarea").type("Look at this! Full demo walkthrough.");
    cy.get('button[type="submit"]').click();

    cy.contains("Open in Studio →").click();
    cy.get('[data-testid="preview-avatar-medallion"]').should("be.visible");

    cy.get('select[data-testid^="medallion-shape-"]').first().select("rounded_rect");
    cy.get('select[data-testid^="medallion-pos-"]').first().select("top-left");
    cy.get('select[data-testid^="medallion-size-"]').first().select("L");

    cy.get('[data-testid="preview-avatar-medallion"]').should("have.css", "border-radius", "12px");
  });
});
