describe("SceneFlow Landing, Signup & Onboarding E2E", () => {
  it("navigates from landing to signup, selects a playbook, and lands in the dark studio", () => {
    const uniqueEmail = `e2e_${Date.now()}@sceneflow.ai`;

    cy.visit("/");
    cy.contains("SceneFlow").should("be.visible");
    cy.contains("Turn One Brief Into High-Retention Videos").should("be.visible");
    cy.contains("Start Free Trial").click();

    cy.url().should("include", "/signup");
    cy.get('input[name="email"]').type(uniqueEmail);
    cy.get('input[name="password"]').type("SuperSecure123");
    cy.contains("Create Account").click();

    cy.url().should("include", "/onboarding");
    cy.get('input[name="workspaceName"]').clear().type("E2E Newsroom");
    cy.contains("Newsroom & Media").click();
    cy.contains("Launch Studio").click();

    cy.url().should("include", "/dashboard");
    cy.contains("SceneFlow Studio").should("be.visible");
  });
});
