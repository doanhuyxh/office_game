using System.Text.Json.Serialization;
using OfficeHub.BuildingBlocks.Auditing;

namespace OfficeHub.Modules.Assets.Domain;

[JsonConverter(typeof(JsonStringEnumConverter<DeviceStatus>))]
public enum DeviceStatus { InStock = 0, InUse = 1, Repair = 2, Retired = 3, Lost = 4 }

[JsonConverter(typeof(JsonStringEnumConverter<BillingCycle>))]
public enum BillingCycle { None = 0, Monthly = 1, Yearly = 2 }

[JsonConverter(typeof(JsonStringEnumConverter<ServiceStatus>))]
public enum ServiceStatus { Active = 0, Cancelled = 1 }

[JsonConverter(typeof(JsonStringEnumConverter<ReviewStatus>))]
public enum ReviewStatus { Open = 0, Closed = 1 }

[JsonConverter(typeof(JsonStringEnumConverter<ReviewDecision>))]
public enum ReviewDecision { Pending = 0, Keep = 1, Revoke = 2 }

[JsonConverter(typeof(JsonStringEnumConverter<AttachmentKind>))]
public enum AttachmentKind { Photo = 0, Invoice = 1, Other = 2 }

[JsonConverter(typeof(JsonStringEnumConverter<HandoverKind>))]
public enum HandoverKind { Assign = 0, Return = 1 }

[JsonConverter(typeof(JsonStringEnumConverter<StocktakeResult>))]
public enum StocktakeResult { Pending = 0, Found = 1, Missing = 2 }

[Audited]
public sealed class Category
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public required string Code { get; set; }
    public required string Name { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public int? DepreciationMonths { get; set; }
}

[Audited]
public sealed class Device
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public required string Code { get; set; }
    public Guid CategoryId { get; set; }
    public required string Name { get; set; }
    public string? Brand { get; set; }
    public string? Model { get; set; }
    public string? SerialNumber { get; set; }
    public DateOnly? PurchaseDate { get; set; }
    public decimal? PurchasePrice { get; set; }
    public DateOnly? WarrantyUntil { get; set; }
    public int? DepreciationMonths { get; set; }
    public DeviceStatus Status { get; set; }
    public Guid? HolderEmployeeId { get; set; }
    public string? Note { get; set; }
    public string? StatusReason { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? UpdatedAt { get; set; }
    public DateTimeOffset? DeletedAt { get; set; }
    public DateTimeOffset? WarrantyReminded30At { get; set; }
    public DateTimeOffset? WarrantyReminded7At { get; set; }
}

public sealed class DeviceAssignment
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid DeviceId { get; set; }
    public Guid EmployeeId { get; set; }
    public DateTimeOffset AssignedAt { get; set; }
    public string? AssignedByName { get; set; }
    public string? AssignNote { get; set; }
    public DateTimeOffset? ReturnedAt { get; set; }
    public string? ReturnedByName { get; set; }
    public string? ReturnNote { get; set; }
}

[Audited]
public sealed class Service
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public required string Name { get; set; }
    public string? Vendor { get; set; }
    public string? Plan { get; set; }
    public string? Url { get; set; }
    public int? SeatLimit { get; set; }
    public BillingCycle BillingCycle { get; set; }
    public decimal? Cost { get; set; }
    public DateOnly? RenewalDate { get; set; }
    public Guid? OwnerDepartmentId { get; set; }
    public Guid? AdminEmployeeId { get; set; }
    public ServiceStatus Status { get; set; }
    public string? Note { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? UpdatedAt { get; set; }
    public DateTimeOffset? RenewalReminded30At { get; set; }
    public DateTimeOffset? RenewalReminded7At { get; set; }
}

[Audited]
public sealed class ServiceSeat
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid ServiceId { get; set; }
    public Guid EmployeeId { get; set; }
    public required string AccountLogin { get; set; }
    public string? Role { get; set; }
    public string? Note { get; set; }
    public DateTimeOffset GrantedAt { get; set; }
    public string? GrantedByName { get; set; }
    public DateTimeOffset? RevokedAt { get; set; }
    public string? RevokedByName { get; set; }
}

public sealed class AccessReview
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public required string Title { get; set; }
    public ReviewStatus Status { get; set; }
    public DateOnly DueDate { get; set; }
    public DateTimeOffset StartedAt { get; set; }
    public string? StartedByName { get; set; }
    public DateTimeOffset? ClosedAt { get; set; }
    public string? ClosedByName { get; set; }
    public DateTimeOffset? RemindedAt { get; set; }
    public List<AccessReviewItem> Items { get; set; } = [];
}

public sealed class AccessReviewItem
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid ReviewId { get; set; }
    public Guid SeatId { get; set; }
    public Guid ServiceId { get; set; }
    public required string ServiceName { get; set; }
    public required string AccountLogin { get; set; }
    public Guid EmployeeId { get; set; }
    public Guid? ReviewerEmployeeId { get; set; }
    public ReviewDecision Decision { get; set; }
    public string? Note { get; set; }
    public DateTimeOffset? DecidedAt { get; set; }
    public string? DecidedByName { get; set; }
}

public sealed class Stocktake
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public required string Title { get; set; }
    public ReviewStatus Status { get; set; }
    public DateTimeOffset StartedAt { get; set; }
    public string? StartedByName { get; set; }
    public DateTimeOffset? ClosedAt { get; set; }
    public string? ClosedByName { get; set; }
    public List<StocktakeItem> Items { get; set; } = [];
}

public sealed class StocktakeItem
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid StocktakeId { get; set; }
    public Guid DeviceId { get; set; }
    public required string DeviceCode { get; set; }
    public required string DeviceName { get; set; }
    public string? SerialNumber { get; set; }
    public Guid? ExpectedHolderEmployeeId { get; set; }
    public StocktakeResult Result { get; set; }
    public string? Note { get; set; }
    public DateTimeOffset? CheckedAt { get; set; }
    public string? CheckedByName { get; set; }
}

public sealed class Sequence
{
    public required string Scope { get; set; }
    public int Value { get; set; }
}

public sealed class OffboardingNotice
{
    public Guid EmployeeId { get; set; }
    public DateTimeOffset NotifiedAt { get; set; }
}

public sealed class DeviceAttachment
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid DeviceId { get; set; }
    public AttachmentKind Kind { get; set; }
    public required string FileName { get; set; }
    public required string ContentType { get; set; }
    public long Size { get; set; }
    public required string FileKey { get; set; }
    public bool Ready { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public Guid CreatedByUserId { get; set; }
    public required string CreatedByName { get; set; }
    public DateTimeOffset? DeletedAt { get; set; }
    public string? DeletedByName { get; set; }
}

public sealed class HandoverRecord
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public required string Number { get; set; }
    public HandoverKind Kind { get; set; }
    public Guid DeviceId { get; set; }
    public Guid AssignmentId { get; set; }
    public Guid EmployeeId { get; set; }
    public required string EmployeeCode { get; set; }
    public required string EmployeeName { get; set; }
    public string? DepartmentName { get; set; }
    public required string DeviceCode { get; set; }
    public required string DeviceName { get; set; }
    public string? CategoryName { get; set; }
    public string? Brand { get; set; }
    public string? Model { get; set; }
    public string? SerialNumber { get; set; }
    public string? Note { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public required string CreatedByName { get; set; }
    public bool RequiresConfirmation { get; set; }
    public DateTimeOffset? ConfirmedAt { get; set; }
    public string? ConfirmedIp { get; set; }
    public DateTimeOffset? RemindedAt { get; set; }
}

public sealed class AssetSettings
{
    public int Id { get; set; } = 1;
    public string? HandoverTemplateKey { get; set; }
    public string? HandoverTemplateName { get; set; }
    public DateTimeOffset? UpdatedAt { get; set; }
    public string? UpdatedByName { get; set; }
}
