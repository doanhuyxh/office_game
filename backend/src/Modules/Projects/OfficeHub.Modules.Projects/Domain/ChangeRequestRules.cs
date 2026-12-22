namespace OfficeHub.Modules.Projects.Domain;

public static class ChangeRequestRules
{
    public static string Code(string projectCode, int number) => $"{projectCode}-CR{number}";

    public static bool CanMove(ChangeRequestStatus from, ChangeRequestStatus to) => (from, to) switch
    {
        (ChangeRequestStatus.Draft, ChangeRequestStatus.Sent or ChangeRequestStatus.Approved or ChangeRequestStatus.Rejected or ChangeRequestStatus.Cancelled) => true,
        (ChangeRequestStatus.Sent, ChangeRequestStatus.Draft or ChangeRequestStatus.Approved or ChangeRequestStatus.Rejected or ChangeRequestStatus.Cancelled) => true,
        _ => false,
    };

    public static bool IsEditable(ChangeRequestStatus s) => s is ChangeRequestStatus.Draft or ChangeRequestStatus.Sent;

    public static decimal? BudgetAddition(decimal? budget, decimal? estimate) => budget is not null && estimate is > 0 ? estimate : null;
}
