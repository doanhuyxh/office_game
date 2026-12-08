namespace OfficeHub.Modules.Sales.Contracts;

/// <summary>
/// Phần công khai của module Sales cho module Projects: gắn dự án với hợp đồng bán, mốc nghiệm thu với đợt thu.
/// KHÔNG trả số tiền (quản lý dự án không xem tiền — chủ dự án chốt 2026-11-08).
/// </summary>
public interface ISalesContractsLookup
{
    Task<SalesContractRef?> GetAsync(Guid contractId, CancellationToken ct = default);
    Task<IReadOnlyList<SalesContractRef>> GetManyAsync(IReadOnlyCollection<Guid> contractIds, CancellationToken ct = default);
    /// <summary>Hợp đồng đang hiệu lực khớp <paramref name="search"/> (số / tên / khách), tối đa 30 — chọn khi gắn dự án.</summary>
    Task<IReadOnlyList<SalesContractRef>> SearchActiveAsync(string? search, CancellationToken ct = default);
    Task<IReadOnlyList<InstallmentRef>> InstallmentsAsync(Guid contractId, CancellationToken ct = default);
    /// <summary>
    /// Các hợp đồng trong <paramref name="contractIds"/> mà tài khoản này được xem theo quyền Sales (người phụ trách, quản lý trực tiếp / gián tiếp
    /// của họ, hoặc quyền Xem tài chính) — gắn hợp đồng vào dự án phải có quyền này (TEST-14).
    /// </summary>
    Task<IReadOnlySet<Guid>> VisibleToAsync(Guid userId, IReadOnlyCollection<Guid> contractIds, CancellationToken ct = default);
    /// <summary>
    /// Mốc dự án đã nghiệm thu → đợt thu gắn với nó đến hạn: hạn thu sau ngày nghiệm thu thì kéo về ngày nghiệm thu (đặt lại mốc nhắc), báo người phụ trách
    /// hợp đồng + kế toán (<paramref name="attachmentCount"/> &gt; 0 → ghi "Kèm N tệp biên bản", TEST-277). Đợt đã huỷ / không tồn tại → false.
    /// </summary>
    Task<bool> MarkAcceptedAsync(Guid installmentId, DateOnly acceptedOn, string milestoneTitle, string projectName, int attachmentCount = 0, CancellationToken ct = default);

    /// <summary>Phụ lục (chưa huỷ) lập từ các yêu cầu thay đổi này — không có số tiền.</summary>
    Task<IReadOnlyList<AppendixRef>> AppendicesOfChangeRequestsAsync(IReadOnlyCollection<Guid> changeRequestIds, CancellationToken ct = default);

    /// <summary>CR có tính tiền được khách đồng ý → báo người phụ trách các hợp đồng (đang hiệu lực) + người có quyền Ghi sổ để lập phụ lục.</summary>
    Task NotifyChangeRequestApprovedAsync(IReadOnlyCollection<Guid> contractIds, string changeRequestCode, string changeRequestTitle, string projectName,
        CancellationToken ct = default);
}

public sealed record AppendixRef(Guid Id, Guid ChangeRequestId, string Code, Guid ContractId, string ContractCode, DateOnly SignedOn);

public sealed record SalesContractRef(Guid Id, string Code, string Title, string CustomerName, string Status, Guid? BusinessLineId);

public sealed record InstallmentRef(Guid Id, Guid ContractId, string Title, DateOnly DueOn, bool Cancelled);
