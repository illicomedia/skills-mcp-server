Feature: Reading a skill's rules
  As a coding agent, I want the rules of a skill the developer downloaded,
  so that I apply them, and never rules nobody wrote.

  Scenario: RUL-01 A downloaded free skill is served with one watermark line
    Given a project with the downloaded skill "qa-core"
    When the client calls the tool "get_skill_rules" for "qa-core" in the project
    Then the answer is the skill's SKILL.md under exactly one watermark line

  Scenario: RUL-02 A skill that is not downloaded is an error with download instructions
    Given an empty project
    When the client calls the tool "get_skill_rules" for "qa-core" in the project
    Then the answer is an error that says "not installed"
    And the error gives the skill's download page

  Scenario: RUL-03 An empty SKILL.md is an error, never an empty set of rules
    Given a project where the skill "qa-core" has an empty SKILL.md
    When the client calls the tool "get_skill_rules" for "qa-core" in the project
    Then the answer is an error that says "empty"

  Scenario: RUL-04 A paid skill without a license is restricted
    Given a project with the downloaded skill "qa-security"
    When the client calls the tool "get_skill_rules" for "qa-security" in the project
    Then the answer says "Access Restricted"
    And the answer does not contain the skill's rules

  Scenario: RUL-05 An unknown skill id is refused
    Given an empty project
    When the client calls the tool "get_skill_rules" for "no-such-skill" in the project
    Then the answer is an error that says "Unknown skill"
