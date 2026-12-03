namespace TaskManagement.Identity.Common;

public static class ResultHttpExtensions
{
    /// <summary>Maps a failed <see cref="Result{T}"/> onto an RFC 7807 problem response.</summary>
    public static IResult ToProblem<T>(this Result<T> result)
    {
        if (result.IsSuccess)
        {
            throw new InvalidOperationException("Cannot convert a successful result to a problem response.");
        }

        var (status, title) = result.Kind switch
        {
            ErrorKind.Validation => (StatusCodes.Status400BadRequest, "Validation failed"),
            ErrorKind.NotFound => (StatusCodes.Status404NotFound, "Not found"),
            ErrorKind.Conflict => (StatusCodes.Status409Conflict, "Conflict"),
            ErrorKind.Unauthorized => (StatusCodes.Status401Unauthorized, "Unauthorized"),
            _ => (StatusCodes.Status500InternalServerError, "Unexpected error")
        };

        return Microsoft.AspNetCore.Http.Results.Problem(
            detail: result.Error,
            statusCode: status,
            title: title);
    }

    /// <summary>Returns <paramref name="onSuccess"/> for a successful result, otherwise a problem response.</summary>
    public static IResult Match<T>(this Result<T> result, Func<T, IResult> onSuccess) =>
        result.IsSuccess ? onSuccess(result.Value!) : result.ToProblem();
}
