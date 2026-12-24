describe("Ticket 12 — Frame.io-Like Review & Timecode Commenting", () => {
  it("generates a review link, posts a timecode-pinned comment, and approves the video", () => {
    const email = `review-e2e-${Date.now()}@sceneflow.ai`;
    cy.visit("/signup");
    cy.get('input[name="email"]').type(email);
    cy.get('input[name="password"]').type("StrongPassword123");
    cy.get('button[type="submit"]').click();

    cy.url().should("include", "/onboarding");
    cy.get('button[type="submit"]').click();
    cy.url().should("include", "/dashboard");

    cy.visit("/projects/new");
    cy.get('input[placeholder*="Project Title"]').type("E2E Review Video");
    cy.get("textarea").type("Hook! Body content.");
    cy.get('button[type="submit"]').click();

    cy.contains("Open in Studio →").click();
    cy.get('[data-testid="share-review-btn"]').click();
    cy.get('[data-testid="open-review-link"]').click();

    cy.url().should("include", "/review/");
    cy.get('[data-testid="review-author-input"]').type("Sarah Client");
    cy.get('[data-testid="review-timecode-input"]').clear().type("4.5");
    cy.get('[data-testid="review-body-input"]').type("Love the intro hook!");
    cy.get('[data-testid="submit-review-comment-btn"]').click();

    cy.get('[data-testid="review-comment-item"]').should("contain", "Love the intro hook!");
    cy.get('[data-testid="review-project-status"]').should("contain", "in_review");

    cy.get('[data-testid="approve-video-btn"]').click();
    cy.get('[data-testid="review-project-status"]').should("contain", "approved");
  });
});
