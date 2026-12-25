describe("Ticket 05b — Consent Verification Teleprompter & Format Selector", () => {
  it("displays the 4-digit server challenge code and toggles between video and signed document", () => {
    const email = `consent-e2e-${Date.now()}@sceneflow.ai`;
    cy.visit("/signup");
    cy.get('input[name="email"]').type(email);
    cy.get('input[name="password"]').type("StrongPassword123");
    cy.get('button[type="submit"]').click();

    cy.url().should("include", "/onboarding");
    cy.get('button[type="submit"]').click();
    cy.url().should("include", "/dashboard");

    cy.visit("/library/characters");
    cy.contains("button", "My Avatar (Photo + Voice)").click();

    cy.get('[data-testid="consent-teleprompter"]')
      .should("be.visible")
      .invoke("text")
      .should("match", /code \d{4}/);

    cy.contains("button", "Signed PDF / Photo").click();
    cy.contains("Upload Signed Attestation").should("be.visible");
  });
});
