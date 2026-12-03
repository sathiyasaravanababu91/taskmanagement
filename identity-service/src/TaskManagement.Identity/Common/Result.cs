namespace TaskManagement.Identity.Common;

public enum ErrorKind
{
    None = 0,
    Validation,
    NotFound,
    Conflict,
    Unauthorized
}

/// <summary>
/// Outcome of a service-layer operation. Keeps business logic free of HTTP concerns
/// so it can be unit tested directly, while endpoints map <see cref="Kind"/> to a status code.
/// </summary>
public sealed class Result<T>
{
    private Result(bool isSuccess, T? value, ErrorKind kind, string? error)
    {
        IsSuccess = isSuccess;
        Value = value;
        Kind = kind;
        Error = error;
    }

    public bool IsSuccess { get; }
    public T? Value { get; }
    public ErrorKind Kind { get; }
    public string? Error { get; }

    public static Result<T> Success(T value) => new(true, value, ErrorKind.None, null);

    public static Result<T> Failure(ErrorKind kind, string error) => new(false, default, kind, error);

    public static Result<T> Validation(string error) => Failure(ErrorKind.Validation, error);
    public static Result<T> NotFound(string error = "Resource not found.") => Failure(ErrorKind.NotFound, error);
    public static Result<T> Conflict(string error) => Failure(ErrorKind.Conflict, error);
    public static Result<T> Unauthorized(string error = "Invalid credentials.") => Failure(ErrorKind.Unauthorized, error);
}
