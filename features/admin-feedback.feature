@admin @admin-feedback
Feature: The survey's answers in the admin
  Admin > Content > Feedback shows what people told us. It is given to people by name: holding the
  admin role is not enough. Nothing can be written about somebody who chose to stay anonymous.

  Background:
    Given an admin user "ann.feedback.admin.bdd@example.com" with role "admin" and password "fb-pw-123"
    And an admin user "bea.feedback.admin.bdd@example.com" with role "admin" and password "fb-pw-123"
    And "ann.feedback.admin.bdd@example.com" has been given Feedback

  Scenario: only somebody given Feedback sees the answers
    Given a survey answer from somebody happy to be contacted
    When I ask for the survey answers without a session
    Then the feedback answer is 401
    When "bea.feedback.admin.bdd@example.com" asks for the survey answers
    Then the feedback answer is 403
    When "ann.feedback.admin.bdd@example.com" asks for the survey answers
    Then the feedback answer is 200
    And that survey answer is in the list, waiting to be contacted

  Scenario: ticking somebody off brings the number down and is recorded without their name
    Given a survey answer from somebody happy to be contacted
    When "ann.feedback.admin.bdd@example.com" saves the notes "Rang Robin on Tuesday" on that answer
    Then the feedback answer is 200
    When "ann.feedback.admin.bdd@example.com" ticks that answer off
    Then the feedback answer is 200
    And one fewer person is waiting to be contacted
    And the answer is saved as contacted with the notes "Rang Robin on Tuesday"
    And the audit log has the change without the name or the notes

  Scenario: an anonymous answer cannot be followed up, and a quote needs their yes
    Given an anonymous survey answer that may not be quoted
    When "ann.feedback.admin.bdd@example.com" ticks that answer off
    Then the feedback answer is 404
    When "ann.feedback.admin.bdd@example.com" saves the notes "I think this was Robin" on that answer
    Then the feedback answer is 404
    When "ann.feedback.admin.bdd@example.com" keeps that answer as a quote
    Then the feedback answer is 404
