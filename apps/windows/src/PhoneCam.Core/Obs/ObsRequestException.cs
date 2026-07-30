namespace PhoneCam.Core.Obs;

public sealed class ObsRequestException : Exception
{
    public ObsRequestException(string requestType, int code, string? comment)
        : base($"OBS request '{requestType}' failed ({code}): {comment ?? "без описания"}")
    {
        RequestType = requestType;
        Code = code;
        Comment = comment;
    }

    public string RequestType { get; }

    public int Code { get; }

    public string? Comment { get; }
}
