describe("SceneFlow Landing & Studio Navigation", () => {
  it("renders the landing page and navigates to the dark studio dashboard", () => {
    cy.visit("/");
    cy.contains("SceneFlow").should("be.visible");
    cy.contains("Turn One Brief Into High-Retention Videos").should("be.visible");
    cy.contains("Start Free Trial").click();
    cy.url().should("include", "/dashboard");
    cy.contains("SceneFlow Studio").should("be.visible");
  });
});
