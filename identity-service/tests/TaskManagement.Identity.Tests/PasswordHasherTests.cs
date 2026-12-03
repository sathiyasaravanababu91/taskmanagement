using Shouldly;
using TaskManagement.Identity.Services;

namespace TaskManagement.Identity.Tests;

public class PasswordHasherTests
{
    private readonly PasswordHasher _hasher = new();

    [Fact]
    public void Hash_then_Verify_accepts_the_original_password()
    {
        var hash = _hasher.Hash("correct horse battery");

        _hasher.Verify("correct horse battery", hash).ShouldBeTrue();
    }

    [Fact]
    public void Verify_rejects_a_different_password()
    {
        var hash = _hasher.Hash("correct horse battery");

        _hasher.Verify("Correct horse battery", hash).ShouldBeFalse();
    }

    [Fact]
    public void Hash_uses_a_fresh_salt_for_every_call()
    {
        var first = _hasher.Hash("same-password");
        var second = _hasher.Hash("same-password");

        first.ShouldNotBe(second);
        _hasher.Verify("same-password", first).ShouldBeTrue();
        _hasher.Verify("same-password", second).ShouldBeTrue();
    }

    [Fact]
    public void Hash_emits_the_documented_storage_format()
    {
        var parts = _hasher.Hash("whatever-password").Split('.');

        parts.Length.ShouldBe(5);
        parts[0].ShouldBe("pbkdf2");
        parts[1].ShouldBe("sha256");
        int.Parse(parts[2]).ShouldBeGreaterThanOrEqualTo(100_000);
    }

    [Theory]
    [InlineData("")]
    [InlineData("not-a-hash")]
    [InlineData("pbkdf2.sha256.210000.only-three-parts")]
    [InlineData("pbkdf2.sha512.210000.c2FsdA==.a2V5")]
    [InlineData("pbkdf2.sha256.zero.c2FsdA==.a2V5")]
    [InlineData("pbkdf2.sha256.210000.!!!not-base64!!!.a2V5")]
    public void Verify_returns_false_for_a_malformed_hash(string malformed)
    {
        _hasher.Verify("any-password", malformed).ShouldBeFalse();
    }

    [Fact]
    public void Verify_returns_false_for_an_empty_password()
    {
        var hash = _hasher.Hash("real-password");

        _hasher.Verify("", hash).ShouldBeFalse();
    }

    [Fact]
    public void Verify_rejects_a_tampered_key_segment()
    {
        var parts = _hasher.Hash("real-password").Split('.');
        parts[4] = Convert.ToBase64String(new byte[32]);

        _hasher.Verify("real-password", string.Join('.', parts)).ShouldBeFalse();
    }

    [Fact]
    public void Hash_rejects_a_blank_password()
    {
        Should.Throw<ArgumentException>(() => _hasher.Hash("   "));
    }
}
