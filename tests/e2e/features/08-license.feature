Feature: Licenses
  As a paying customer, I want my license recognised offline,
  and as anyone, I want a wrong license never to change what I have.

  Scenario: LIC-01 Without a license, the free tier is active
    Given an initialized session without a license
    When the client calls the tool "verify_license" with {}
    Then the answer gives the tier "free"

  Scenario: LIC-02 A license that is not signed is refused and changes nothing
    Given an initialized session without a license
    When the client calls the tool "set_license_key" with an unsigned license
    Then the answer is an error
    And "verify_license" still gives the tier "free"

  Scenario: LIC-03 The owner's real license unlocks the paid skills (local run only)
    Given the owner's license file
    And a project with the downloaded skill "qa-security"
    When the client calls the tool "install_skill" for "qa-security" in the project, confirmed
    Then ".agents/skills/qa-security/SKILL.md" starts with one watermark line naming the license id
    And "get_skill_rules" for "qa-security" gives exactly one watermark line (B10)
