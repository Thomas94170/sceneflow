describe("Ticket 17 — Studio Timeline v2 (Stock B-Roll, Timed Sources, Caption Size)", () => {
  it("searches stock media, adds B-roll clip, sets XL caption size, adds a timed source, and saves", () => {
    const email = `studio-v2-${Date.now()}@sceneflow.ai`;
    cy.visit("/signup");
    cy.get('input[name="email"]').type(email);
    cy.get('input[name="password"]').type("StrongPassword123");
    cy.get('button[type="submit"]').click();

    cy.url().should("include", "/onboarding");
    cy.get('button[type="submit"]').click();
    cy.url().should("include", "/dashboard");

    cy.visit("/projects/new");
    cy.get('input[placeholder*="Project Title"]').type("E2E Studio v2");
    cy.get("textarea").type("Intro hook. Body explanation with stock footage.");
    cy.get('button[type="submit"]').click();

    cy.contains("Open in Studio →").click();
    cy.url().should("include", "/edit");

    cy.get('[data-testid="stock-search-input"]').type("studio");
    cy.get('[data-testid="stock-search-btn"]').click();
    cy.get('[data-testid^="add-stock-"]').first().click();
    cy.get('[data-testid="broll-track-item-0"]').should("be.visible");

    cy.get('[data-testid="caption-size-XL"]').click();
    cy.get('[data-testid="preview-caption-chunk"]').should("have.css", "font-size", "27px");

    cy.get('[data-testid="add-source-toggle-btn"]').click();
    cy.get('input[placeholder*="Source Title"]').type("MIT AI Study");
    cy.get('input[placeholder*="Source URL"]').type("https://example.com/mit");
    cy.get('[data-testid="confirm-add-source-btn"]').click();
    cy.contains("MIT AI Study").should("be.visible");

    cy.contains("button", "Save Timeline").click();
    cy.contains("Timeline saved.").should("be.visible");
  });
});
