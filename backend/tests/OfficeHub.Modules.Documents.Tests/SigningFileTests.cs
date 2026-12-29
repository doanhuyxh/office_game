using OfficeHub.BuildingBlocks.Storage;
using OfficeHub.Modules.Documents.Domain;

namespace OfficeHub.Modules.Documents.Tests;

public class SigningFileTests
{
    [Theory]
    [InlineData("key.properties")]
    [InlineData("softnight-upload.jks")]
    [InlineData("debug.KEYSTORE")]
    public void Signing_files_are_accepted_only_by_the_library_and_forced_confidential(string name)
    {
        Assert.True(DocumentRules.IsSigningFile(name));
        Assert.True(DocumentRules.IsAllowedFile(name));
        Assert.False(FileTypes.IsAllowed(name));
        Assert.Equal(Classification.Confidential, DocumentRules.ClassificationFor(name, Classification.Internal));
        Assert.Equal(Classification.Confidential, DocumentRules.ClassificationFor(name, Classification.Restricted));
    }

    [Theory]
    [InlineData("a.exe")]
    [InlineData("key.jks.exe")]
    [InlineData("jks")]
    public void Other_unknown_extensions_stay_rejected(string name) => Assert.False(DocumentRules.IsAllowedFile(name));

    [Theory]
    [InlineData("key.properties", true)]
    [InlineData("a.TXT", true)]
    [InlineData("a.md", true)]
    [InlineData("a.json", true)]
    [InlineData("a.csv", true)]
    [InlineData("a.xml", true)]
    [InlineData("a.log", true)]
    [InlineData("a.html", false)]
    [InlineData("a.jks", false)]
    [InlineData("a.keystore", false)]
    public void Text_preview_covers_plain_text_only(string name, bool expected) => Assert.Equal(expected, DocumentRules.IsTextPreview(name));

    [Fact]
    public void Normal_files_keep_the_requested_classification() =>
        Assert.Equal(Classification.Internal, DocumentRules.ClassificationFor("a.pdf", Classification.Internal));
}
