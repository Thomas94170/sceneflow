describe("Ticket 18 — Studio Workspace v3 (3-Column, Listen & Approve, Director Chat, Files Explorer)", () => {
  it("runs voice preview, iterates via Director prompt, and inspects an isolated asset in Files", () => {
    const email = `studio-v3-${Date.now()}@sceneflow.ai`;
    cy.visit("/signup");
    cy.get('input[name="email"]').type(email);
    cy.get('input[name="password"]').type("StrongPassword123");
    cy.get('button[type="submit"]').click();

    cy.url().should("include", "/onboarding");
    cy.get('button[type="submit"]').click();
    cy.url().should("include", "/dashboard");

    cy.visit("/projects/new");
    cy.get('input[placeholder*="Project Title"]').type("E2E Studio v3");
    cy.get("textarea").type("Intro hook. Body explanation.");
    cy.get('button[type="submit"]').click();

    cy.contains("Open in Studio →").click();
    cy.url().should("include", "/edit");

    cy.get('[data-testid="director-brief-summary"]').should("be.visible");
    cy.get('[data-testid="studio-assets-panel"]').should("be.visible");

    cy.get('[data-testid="listen-voice-btn"]').click();
    cy.get('[data-testid="approve-voice-btn"]').should("be.visible").click();
    cy.get('[data-testid="approve-voice-btn"]').should("contain", "Voice Approved");

    cy.get('[data-testid="director-chat-input"]').type("Set captions to XL");
    cy.get('[data-testid="director-chat-send"]').click();
    cy.get('[data-testid="preview-caption-chunk"]').should("have.css", "font-size", "27px");

    cy.get('[data-testid="stock-search-input"]').type("studio");
    cy.get('[data-testid="stock-search-btn"]').click();
    cy.get('[data-testid^="add-stock-"]').first().click();

    cy.get('[data-testid="files-folder-video"]').click();
    cy.get('[data-testid^="asset-item-"]').first().click();
    cy.get('[data-testid="isolated-asset-viewer"]').should("be.visible");
  });
});
