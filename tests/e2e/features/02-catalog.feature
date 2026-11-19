Feature: Catalog and version
  As a developer, I want to see which skills exist and which version I run,
  so that I can choose skills and know when to update.

  Scenario: CAT-01 The free tier sees the whole catalog, with the paid skills marked
    Given an initialized session without a license
    When the client calls the tool "list_skills" with {}
    Then the answer lists the skill "qa-core" as available
    And the answer lists the skill "qa-security" as requiring a license

  Scenario: CAT-02 The catalog filters by category
    Given an initialized session without a license
    When the client calls the tool "list_skills" with {"category": "language"}
    Then the answer lists only skills of the category "language"

  Scenario: CAT-03 The version is the package's, and nothing is sent anywhere
    Given an initialized session
    When the client calls the tool "get_version" with {}
    Then the answer gives the package version
    And no network connection was opened
