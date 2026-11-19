Feature: Connection and protocol
  As an MCP client (Claude Code, Cursor, VS Code...), I want a standard handshake,
  so that the server works like any other MCP server.

  Scenario: CON-01 The handshake negotiates the protocol revision
    When the client initializes with protocol "2024-11-05"
    Then the server answers protocol "2024-11-05"
    And the server names itself "fredo-qa-mcp-server" with the package version
    And the server declares the "tools" capability

  Scenario: CON-02 An unknown revision falls back to the one the server speaks
    When the client initializes with protocol "1999-01-01"
    Then the server answers protocol "2024-11-05"

  Scenario: CON-03 The tool list is complete and every tool has a schema
    Given an initialized session
    When the client lists the tools
    Then the tools are "get_skill_rules, get_version, install_skill, list_skills, prune_skills, quick_check, set_license_key, sync_workspace_skills, verify_license"
    And every tool has a description and an object input schema

  Scenario: CON-04 Ping answers
    Given an initialized session
    When the client sends "ping"
    Then the answer is an empty result

  Scenario: CON-05 An unknown method is a JSON-RPC error
    Given an initialized session
    When the client sends "tools/unknown"
    Then the answer is the JSON-RPC error -32601

  Scenario: CON-06 An unknown tool is refused
    Given an initialized session
    When the client calls the tool "no_such_tool" with {}
    Then the answer is the JSON-RPC error -32601

  Scenario: CON-07 A broken line does not end the session
    Given an initialized session
    When the client sends a line that is not JSON
    Then the answer is the JSON-RPC error -32700
    And the next request is still answered
