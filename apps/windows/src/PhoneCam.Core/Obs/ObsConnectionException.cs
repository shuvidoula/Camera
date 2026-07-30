namespace PhoneCam.Core.Obs;

public sealed class ObsConnectionException : Exception
{
    public ObsConnectionException(string message)
        : base(message)
    {
    }

    public ObsConnectionException(string message, Exception innerException)
        : base(message, innerException)
    {
    }
}
