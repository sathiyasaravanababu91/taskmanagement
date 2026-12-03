# Build context is this repository's root — nothing outside it is needed.
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY src/TaskManagement.Gateway/TaskManagement.Gateway.csproj src/TaskManagement.Gateway/
RUN dotnet restore src/TaskManagement.Gateway/TaskManagement.Gateway.csproj

COPY src/TaskManagement.Gateway/ src/TaskManagement.Gateway/
RUN dotnet publish src/TaskManagement.Gateway/TaskManagement.Gateway.csproj -c Release -o /app

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
COPY --from=build /app .

ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080

ENTRYPOINT ["dotnet", "TaskManagement.Gateway.dll"]
