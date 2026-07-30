namespace PhoneCam.Core.Models;

public sealed record ConnectionProfile(
    string Room,
    string Secret,
    string ConnectionCode,
    string SenderUrl,
    string ReceiverUrl);
