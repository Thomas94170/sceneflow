describe("Ticket 09 — Retention Curve Overlay & Director Loop", () => {
  it("imports a retention curve, renders it on timeline, and promotes winning hook to Director rule", () => {
    const email = `analytics-e2e-${Date.now()}@sceneflow.ai`;
    cy.visit("/signup");
    cy.get('input[name="email"]').type(email);
    cy.get('input[name="password"]').type("StrongPassword123");
    cy.get('button[type="submit"]').click();

    cy.url().should("include", "/onboarding");
    cy.get('button[type="submit"]').click();
    cy.url().should("include", "/dashboard");

    cy.visit("/projects/new");
    cy.get('input[placeholder*="Project Title"]').type("E2E Retention Project");
    cy.get("textarea").type("Hook! Body content.");
    cy.get('button[type="submit"]').click();
    cy.contains("Open in Studio →").should("be.visible");

    cy.visit("/analytics");
    cy.get('[data-testid="import-retention-btn"]').click();
    cy.get('[data-testid="retention-curve-chart"] svg polyline').should("be.visible");

    cy.get('[data-testid="promote-winner-btn"]').click();
    cy.contains("Winning hook promoted and rule added to Director!").should("be.visible");
  });
});
