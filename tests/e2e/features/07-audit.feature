Feature: The project audit (quick_check)
  As a developer, I want a local audit of my project's quality setup,
  so that I see what is missing without sending my code anywhere.

  Scenario: AUD-01 The audit reports a score and its checks, and changes nothing
    Given the sample website project
    When the client calls the tool "quick_check" in the project
    Then the answer is a report with a status, a score and its checks
    And the project is unchanged, byte for byte

  Scenario: AUD-02 A secret file not ignored by git is flagged
    Given a git project with an ".env" file that is not ignored
    When the client calls the tool "quick_check" in the project
    Then the report flags the ".env" file
