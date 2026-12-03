namespace TaskManagement.Tasks.Tests.Support;

/// <summary>Controllable clock so timestamp and overdue logic is deterministic.</summary>
public sealed class MutableTimeProvider(DateTimeOffset now) : TimeProvider
{
    public DateTimeOffset Now { get; set; } = now;

    public override DateTimeOffset GetUtcNow() => Now;

    public void Advance(TimeSpan by) => Now = Now.Add(by);
}
