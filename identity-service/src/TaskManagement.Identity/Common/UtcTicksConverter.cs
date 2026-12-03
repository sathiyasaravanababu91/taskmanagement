using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace TaskManagement.Identity.Common;

/// <summary>
/// Stores a <see cref="DateTimeOffset"/> as UTC ticks.
/// SQLite cannot ORDER BY or compare its native DateTimeOffset representation, so
/// persisting the instant as a 64-bit integer keeps sorting and filtering working.
/// Values round-trip as UTC; the original offset is not preserved (the app uses UTC throughout).
/// </summary>
public sealed class UtcTicksConverter : ValueConverter<DateTimeOffset, long>
{
    public UtcTicksConverter()
        : base(
            value => value.UtcTicks,
            ticks => new DateTimeOffset(ticks, TimeSpan.Zero))
    {
    }
}

/// <inheritdoc cref="UtcTicksConverter"/>
public sealed class NullableUtcTicksConverter : ValueConverter<DateTimeOffset?, long?>
{
    public NullableUtcTicksConverter()
        : base(
            value => value.HasValue ? value.Value.UtcTicks : null,
            ticks => ticks.HasValue ? new DateTimeOffset(ticks.Value, TimeSpan.Zero) : null)
    {
    }
}
