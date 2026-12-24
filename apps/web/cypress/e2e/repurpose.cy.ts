describe("Ticket 10 — Multi-Repurposing Pack UI", () => {
  it("switches between 9:16, 16:9, and 4:5 previews and generates repurposed variants", () => {
    const email = `repurpose-e2e-${Date.now()}@sceneflow.ai`;
    cy.visit("/signup");
    cy.get('input[name="email"]').type(email);
    cy.get('input[name="password"]').type("StrongPassword123");
    cy.get('button[type="submit"]').click();

    cy.url().should("include", "/onboarding");
    cy.get('button[type="submit"]').click();
    cy.url().should("include", "/dashboard");

    cy.visit("/projects/new");
    cy.get('input[placeholder*="Project Title"]').type("E2E Repurpose Video");
    cy.get("textarea").type("Hook! Body content.");
    cy.get('button[type="submit"]').click();

    cy.contains("Open in Studio →").click();
    cy.contains("Repurpose Pack →").click();
    cy.url().should("include", "/repurpose");

    cy.get('[data-testid="tab-9:16"]').click();
    cy.get('[data-testid="repurpose-preview-stage"]').should("contain", "9:16 VERTICAL");

    cy.get('[data-testid="tab-16:9"]').click();
    cy.get('[data-testid="repurpose-preview-stage"]').should("contain", "16:9 SLIDES + AVATAR MEDALLION");

    cy.get('[data-testid="tab-carousel_4_5"]').click();
    cy.get('[data-testid="repurpose-preview-stage"]').should("contain", "4:5 Carousel Card");

    cy.get('[data-testid="generate-repurpose-btn"]').click();
    cy.contains("Multi-repurposing pack generated").should("be.visible");
  });
});
